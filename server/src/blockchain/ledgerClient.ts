
import {
  Contract,
  Interface,
  JsonRpcProvider,
  NonceManager,
  Wallet,
  getAddress,
  getBytes,
} from 'ethers';
import { electionChainId } from './anchorUtils.js';
import { EVOTE_LEDGER_ABI } from './ledgerAbi.js';

export type LedgerBallot = {
  ciphertextHash: string;
  nullifier: string;
  ciphertext: Buffer;
};

export type LedgerBallotRecord = LedgerBallot & {
  electionId: string;
  index: number;
  chainHead: string;
  transactionHash: string;
  logIndex: number;
  blockNumber: number;
  blockHash: string;
  parentHash: string;
  timestamp: number;
};

export type LedgerElectionState = {
  registered: boolean;
  closed: boolean;
  finalized: boolean;
  expectedBallots: number;
  ballotsRecorded: number;
  chainHead: string;
  tallyHash: string;
};

export interface IBlockchainLedger {
  readonly maxBatchSize: number;
  getChainStatus(): Promise<{ chainId: number; contractAddress: string; connected: true }>;
  registerElection(electionId: string): Promise<void>;
  reRegisterElection(electionId: string): Promise<void>;
  closeElection(electionId: string, expectedBallotCount: number): Promise<void>;
  getElectionState(electionId: string): Promise<LedgerElectionState>;
  getBallotRecords(electionId: string): Promise<LedgerBallotRecord[]>;
  getFinalizationTransactionHash(electionId: string): Promise<string | null>;
  isNullifierUsed(electionId: string, nullifier: string): Promise<boolean>;
  recordBallots(electionId: string, startIndex: number, ballots: LedgerBallot[]): Promise<string>;
  anchorTally(electionId: string, ballotSetHash: string): Promise<void>;
}

export type BlockchainLedgerConfig = {
  rpcUrl: string;
  chainId: number;
  contractAddress?: string;
  bootstrapContractAddress?: string;
  operatorPrivateKey: string;
  maxBatchSize: number;
  expectedDeploymentBlockNumber?: number;
  expectedDeploymentBlockHash?: string;
};

export type ActiveDeploymentIdentity = {
  id: string;
  chainId: number;
  contractAddress: string;
  deploymentBlockNumber: number;
  deploymentBlockHash: string;
};

class EthersBlockchainLedger implements IBlockchainLedger {
  readonly maxBatchSize: number;
  private readonly provider: JsonRpcProvider;
  private readonly contract: Contract;
  private readonly contractInterface: Interface;
  private networkVerified = false;

  constructor(config: BlockchainLedgerConfig) {
    this.maxBatchSize = config.maxBatchSize;
    this.expectedDeploymentBlockNumber = config.expectedDeploymentBlockNumber;
    this.expectedDeploymentBlockHash = config.expectedDeploymentBlockHash;
    this.provider = new JsonRpcProvider(config.rpcUrl, undefined, { cacheTimeout: -1 });
    const wallet = new NonceManager(new Wallet(config.operatorPrivateKey, this.provider));
    if (!config.contractAddress) throw new Error('Blockchain contract address is required');
    const address = getAddress(config.contractAddress);
    this.contractInterface = new Interface(EVOTE_LEDGER_ABI);
    this.contract = new Contract(address, this.contractInterface, wallet);
    this.expectedChainId = BigInt(config.chainId);
  }

  private readonly expectedChainId: bigint;
  private readonly expectedDeploymentBlockNumber?: number;
  private readonly expectedDeploymentBlockHash?: string;

  async getChainStatus(): Promise<{ chainId: number; contractAddress: string; connected: true }> {
    const network = await this.provider.getNetwork();
    if (network.chainId !== this.expectedChainId) throw new Error('Blockchain chain ID mismatch');
    const contractAddress = await this.contract.getAddress();
    const code = await this.provider.getCode(contractAddress);
    if (code === '0x') throw new Error('Configured blockchain contract is not deployed');
    if (
      this.expectedDeploymentBlockNumber !== undefined &&
      this.expectedDeploymentBlockHash !== undefined
    ) {
      const deploymentBlock = await this.provider.getBlock(this.expectedDeploymentBlockNumber);
      if (deploymentBlock?.hash !== this.expectedDeploymentBlockHash) {
        throw new Error('Blockchain deployment identity mismatch; chain reset or deployment changed');
      }
    }
    return {
      chainId: Number(network.chainId),
      contractAddress,
      connected: true,
    };
  }

  async findContractDeploymentBlock(): Promise<{ number: number; hash: string }> {
    const address = await this.contract.getAddress();
    let low = 0;
    let high = await this.provider.getBlockNumber();
    if ((await this.provider.getCode(address, high)) === '0x') {
      throw new Error('Configured blockchain contract is not deployed');
    }
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if ((await this.provider.getCode(address, middle)) === '0x') low = middle + 1;
      else high = middle;
    }
    const block = await this.provider.getBlock(low);
    if (!block?.hash) throw new Error('Unable to identify the contract deployment block');
    return { number: low, hash: block.hash };
  }

  async registerElection(electionId: string): Promise<void> {
    await this.verifyNetwork();
    const transaction = await this.contract.registerElection(electionChainId(electionId));
    await this.waitForSuccessfulTransaction(transaction);
  }

  async isNullifierUsed(electionId: string, nullifier: string): Promise<boolean> {
    await this.verifyNetwork();
    return Boolean(
      await this.contract.nullifierUsed(electionChainId(electionId), `0x${nullifier.replace(/^0x/, '')}`),
    );
  }

  async reRegisterElection(electionId: string): Promise<void> {
    await this.verifyNetwork();
    const transaction = await this.contract.reRegisterElection(electionChainId(electionId));
    await this.waitForSuccessfulTransaction(transaction);
  }

  async closeElection(electionId: string, expectedBallotCount: number): Promise<void> {
    await this.verifyNetwork();
    const transaction = await this.contract.closeElection(
      electionChainId(electionId),
      expectedBallotCount,
    );
    await this.waitForSuccessfulTransaction(transaction);
  }

  async getElectionState(electionId: string): Promise<LedgerElectionState> {
    await this.verifyNetwork();
    const id = electionChainId(electionId);
    const [registered, closed, finalized, expectedBallots, ballotsRecorded, chainHead, tallyHash] = await Promise.all([
      this.contract.electionRegistered(id),
      this.contract.electionClosed(id),
      this.contract.electionFinalized(id),
      this.contract.expectedBallots(id),
      this.contract.ballotsRecorded(id),
      this.contract.chainHead(id),
      this.contract.tallyHash(id),
    ]);
    return {
      registered: Boolean(registered),
      closed: Boolean(closed),
      finalized: Boolean(finalized),
      expectedBallots: this.safeInteger(expectedBallots, 'expected ballot count'),
      ballotsRecorded: this.safeInteger(ballotsRecorded, 'recorded ballot count'),
      chainHead: String(chainHead),
      tallyHash: String(tallyHash),
    };
  }

  async getBallotRecords(electionId: string): Promise<LedgerBallotRecord[]> {
    await this.verifyNetwork();
    const event = this.contractInterface.getEvent('BallotRecorded');
    if (!event) throw new Error('EVoteLedger BallotRecorded event is missing from the ABI');
    const logs = await this.provider.getLogs({
      address: await this.contract.getAddress(),
      fromBlock: 0,
      toBlock: 'latest',
      topics: [event.topicHash, electionChainId(electionId)],
    });
    logs.sort((left, right) => left.blockNumber - right.blockNumber || left.index - right.index);

    const records: LedgerBallotRecord[] = [];
    for (const log of logs) {
      const parsed = this.contractInterface.parseLog(log);
      if (!parsed) throw new Error('Unable to decode EVoteLedger ballot event');
      const block = await this.provider.getBlock(log.blockNumber);
      if (!block?.hash || !block.parentHash) {
        throw new Error(`Block metadata unavailable for block ${log.blockNumber}`);
      }
      records.push({
        electionId: String(parsed.args[0]),
        index: this.safeInteger(parsed.args[1], 'ballot index'),
        ciphertextHash: String(parsed.args[2]),
        nullifier: String(parsed.args[3]),
        ciphertext: Buffer.from(getBytes(parsed.args[4])),
        chainHead: String(parsed.args[5]),
        transactionHash: log.transactionHash,
        logIndex: log.index,
        blockNumber: block.number,
        blockHash: block.hash,
        parentHash: block.parentHash,
        timestamp: block.timestamp,
      });
    }
    return records;
  }

  async getFinalizationTransactionHash(electionId: string): Promise<string | null> {
    await this.verifyNetwork();
    const filter = this.contract.filters.ElectionFinalized(electionChainId(electionId));
    const events = await this.contract.queryFilter(filter, 0, 'latest');
    const latest = events.at(-1);
    return latest?.transactionHash ?? null;
  }

  async recordBallots(
    electionId: string,
    startIndex: number,
    ballots: LedgerBallot[],
  ): Promise<string> {
    if (ballots.length === 0 || ballots.length > this.maxBatchSize || this.maxBatchSize > 50) {
      throw new Error(`Blockchain batch size must be between 1 and ${Math.min(this.maxBatchSize, 50)}`);
    }
    await this.verifyNetwork();
    const transaction = await this.contract.recordBallots(
      electionChainId(electionId),
      ballots.map((_, offset) => startIndex + offset),
      ballots.map((ballot) => `0x${ballot.ciphertextHash}`),
      ballots.map((ballot) => `0x${ballot.nullifier}`),
      ballots.map((ballot) => `0x${ballot.ciphertext.toString('hex')}`),
    );
    await this.waitForSuccessfulTransaction(transaction);
    return transaction.hash;
  }

  async anchorTally(electionId: string, ballotSetHash: string): Promise<void> {
    await this.verifyNetwork();

    const expectedHash = `0x${ballotSetHash.replace(/^0x/, '')}`;
    const state = await this.getElectionState(electionId);

    if (state.finalized) {
      const actual = Buffer.from(getBytes(state.tallyHash));
      const expected = Buffer.from(getBytes(expectedHash));

      if (!actual.equals(expected)) {
        throw new Error(
          'Finalized on-chain tally hash does not match the requested ballot set',
        );
      }

      // The contract has already finalized this exact tally.
      // Do not submit another transaction.
      return;
    }

    const transaction = await this.contract.anchorTally(
      electionChainId(electionId),
      expectedHash,
    );

    await this.waitForSuccessfulTransaction(transaction);
  }

  private async verifyNetwork(): Promise<void> {
    if (this.networkVerified) return;
    const network = await this.provider.getNetwork();
    if (network.chainId !== this.expectedChainId) {
      throw new Error(`Blockchain chain ID mismatch: expected ${this.expectedChainId}, received ${network.chainId}`);
    }
    this.networkVerified = true;
  }

  private async waitForSuccessfulTransaction(transaction: { wait: () => Promise<{ status: number | null } | null> }) {
    const receipt = await transaction.wait();
    if (!receipt || receipt.status !== 1) {
      throw new Error('Blockchain transaction did not complete successfully');
    }
  }

  private safeInteger(value: bigint, label: string): number {
    const number = Number(value);
    if (!Number.isSafeInteger(number)) throw new Error(`Blockchain ${label} exceeds the safe integer range`);
    return number;
  }
}

export function createBlockchainLedger(
  enabled: boolean,
  config: BlockchainLedgerConfig | null,
): IBlockchainLedger | null {
  if (!enabled) return null;
  if (!config) throw new Error('Blockchain settings are required when blockchain anchoring is enabled');
  return new EthersBlockchainLedger(config);
}

export function createActiveDeploymentLedger(
  enabled: boolean,
  config: BlockchainLedgerConfig | null,
  resolveActiveDeployment: () => Promise<ActiveDeploymentIdentity | null>,
  persistBootstrapDeployment: (
    deployment: Omit<ActiveDeploymentIdentity, 'id'>,
  ) => Promise<ActiveDeploymentIdentity>,
): IBlockchainLedger | null {
  if (!enabled) return null;
  if (!config) throw new Error('Blockchain settings are required when blockchain anchoring is enabled');
  let currentKey = '';
  let currentLedger: EthersBlockchainLedger | null = null;
  const activeLedger = async (): Promise<EthersBlockchainLedger> => {
    let deployment = await resolveActiveDeployment();
    if (!deployment) {
      if (!config.bootstrapContractAddress) {
        throw new Error('CHAIN_CONTRACT_ADDRESS is required until an ACTIVE ChainDeployment exists');
      }
      const bootstrapLedger = new EthersBlockchainLedger({
        ...config,
        contractAddress: config.bootstrapContractAddress,
      });
      await bootstrapLedger.getChainStatus();
      const block = await bootstrapLedger.findContractDeploymentBlock();
      deployment = await persistBootstrapDeployment({
        chainId: config.chainId,
        contractAddress: config.bootstrapContractAddress,
        deploymentBlockNumber: block.number,
        deploymentBlockHash: block.hash,
      });
    }

    const key = [
      deployment.id,
      deployment.chainId,
      deployment.contractAddress.toLowerCase(),
      deployment.deploymentBlockNumber,
      deployment.deploymentBlockHash.toLowerCase(),
    ].join(':');
    if (key !== currentKey) {
      currentLedger = new EthersBlockchainLedger({
        ...config,
        chainId: deployment.chainId,
        contractAddress: deployment.contractAddress,
        expectedDeploymentBlockNumber: deployment.deploymentBlockNumber,
        expectedDeploymentBlockHash: deployment.deploymentBlockHash,
      });
      currentKey = key;
    }
    if (!currentLedger) throw new Error('Active blockchain deployment could not be loaded');
    return currentLedger;
  };

  const required = async <T>(operation: (ledger: EthersBlockchainLedger) => Promise<T>): Promise<T> =>
    operation(await activeLedger());
  return {
    get maxBatchSize() {
      return config.maxBatchSize;
    },
    getChainStatus: () => required((ledger) => ledger.getChainStatus()),
    registerElection: (electionId) => required((ledger) => ledger.registerElection(electionId)),
    reRegisterElection: (electionId) => required((ledger) => ledger.reRegisterElection(electionId)),
    closeElection: (electionId, count) => required((ledger) => ledger.closeElection(electionId, count)),
    getElectionState: (electionId) => required((ledger) => ledger.getElectionState(electionId)),
    getBallotRecords: (electionId) => required((ledger) => ledger.getBallotRecords(electionId)),
    getFinalizationTransactionHash: (electionId) =>
      required((ledger) => ledger.getFinalizationTransactionHash(electionId)),
    isNullifierUsed: (electionId, nullifier) =>
      required((ledger) => ledger.isNullifierUsed(electionId, nullifier)),
    recordBallots: (electionId, startIndex, ballots) =>
      required((ledger) => ledger.recordBallots(electionId, startIndex, ballots)),
    anchorTally: (electionId, ballotSetHash) =>
      required((ledger) => ledger.anchorTally(electionId, ballotSetHash)),
  };
}
