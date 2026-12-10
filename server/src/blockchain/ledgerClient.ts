import {
  Contract,
  Interface,
  JsonRpcProvider,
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
  closed: boolean;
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
  recordBallots(electionId: string, startIndex: number, ballots: LedgerBallot[]): Promise<void>;
  anchorTally(electionId: string, ballotSetHash: string): Promise<void>;
}

export type BlockchainLedgerConfig = {
  rpcUrl: string;
  chainId: number;
  contractAddress: string;
  operatorPrivateKey: string;
  maxBatchSize: number;
};

class EthersBlockchainLedger implements IBlockchainLedger {
  readonly maxBatchSize: number;
  private readonly provider: JsonRpcProvider;
  private readonly contract: Contract;
  private readonly contractInterface: Interface;
  private networkVerified = false;

  constructor(config: BlockchainLedgerConfig) {
    this.maxBatchSize = config.maxBatchSize;
    this.provider = new JsonRpcProvider(config.rpcUrl);
    const wallet = new Wallet(config.operatorPrivateKey, this.provider);
    const address = getAddress(config.contractAddress);
    this.contractInterface = new Interface(EVOTE_LEDGER_ABI);
    this.contract = new Contract(address, this.contractInterface, wallet);
    this.expectedChainId = BigInt(config.chainId);
  }

  private readonly expectedChainId: bigint;

  async getChainStatus(): Promise<{ chainId: number; contractAddress: string; connected: true }> {
    const network = await this.provider.getNetwork();
    if (network.chainId !== this.expectedChainId) throw new Error('Blockchain chain ID mismatch');
    return {
      chainId: Number(network.chainId),
      contractAddress: await this.contract.getAddress(),
      connected: true,
    };
  }

  async registerElection(electionId: string): Promise<void> {
    await this.verifyNetwork();
    const transaction = await this.contract.registerElection(electionChainId(electionId));
    await this.waitForSuccessfulTransaction(transaction);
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
    const [closed, expectedBallots, ballotsRecorded, chainHead, tallyHash] = await Promise.all([
      this.contract.electionClosed(id),
      this.contract.expectedBallots(id),
      this.contract.ballotsRecorded(id),
      this.contract.chainHead(id),
      this.contract.tallyHash(id),
    ]);
    return {
      closed: Boolean(closed),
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

  async recordBallots(
    electionId: string,
    startIndex: number,
    ballots: LedgerBallot[],
  ): Promise<void> {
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
  }

  async anchorTally(electionId: string, ballotSetHash: string): Promise<void> {
    await this.verifyNetwork();
    const transaction = await this.contract.anchorTally(
      electionChainId(electionId),
      `0x${ballotSetHash}`,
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
