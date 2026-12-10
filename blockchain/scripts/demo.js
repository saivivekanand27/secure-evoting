import { createHash, generateKeyPairSync, randomBytes, publicEncrypt, constants } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  ContractFactory,
  JsonRpcProvider,
  ZeroHash,
  hexlify,
  keccak256,
  sha256,
  solidityPackedKeccak256,
  toUtf8Bytes,
} from "ethers";

const rpcUrl = process.env.BLOCKCHAIN_RPC_URL ?? "http://127.0.0.1:8545";
const provider = new JsonRpcProvider(rpcUrl);

try {
  const network = await provider.getNetwork();
  if (network.chainId !== 31337n) {
    throw new Error("The demo only deploys to the local Hardhat chain (chain ID 31337)");
  }

  const artifactPath = fileURLToPath(new URL("../artifacts/contracts/EVoteLedger.sol/EVoteLedger.json", import.meta.url));
  const artifact = JSON.parse(readFileSync(artifactPath, "utf8"));
  const signer = await provider.getSigner(0);
  const factory = new ContractFactory(artifact.abi, artifact.bytecode, signer);
  const ledger = await factory.deploy();
  const deploymentReceipt = await ledger.deploymentTransaction().wait();
  await ledger.waitForDeployment();

  const { publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 3072,
    publicKeyEncoding: { type: "spki", format: "der" },
    privateKeyEncoding: { type: "pkcs8", format: "der" },
  });
  const electionId = keccak256(toUtf8Bytes(`demo-election-${Date.now()}`));
  const ballots = Array.from({ length: 3 }, (_, index) => {
    const ciphertext = hexlify(publicEncrypt({
      key: publicKey,
      format: "der",
      type: "spki",
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    }, Buffer.from(`synthetic demo ballot ${index}`, "utf8")));
    return {
      ciphertext,
      ballotHash: sha256(ciphertext),
      nullifier: hexlify(randomBytes(32)),
    };
  });

  await (await ledger.closeElection(electionId, ballots.length)).wait();
  const ballotReceipt = await (
    await ledger.recordBallots(
      electionId,
      ballots.map((_, index) => index),
      ballots.map((ballot) => ballot.ballotHash),
      ballots.map((ballot) => ballot.nullifier),
      ballots.map((ballot) => ballot.ciphertext),
    )
  ).wait();

  const sortedHashes = ballots.map((ballot) => `0x${ballot.ballotHash.slice(2).toLowerCase()}`).sort();
  const ballotSetHash = `0x${createHash("sha256").update(JSON.stringify(sortedHashes)).digest("hex")}`;
  await (await ledger.anchorTally(electionId, ballotSetHash)).wait();

  const eventLogs = await ledger.queryFilter(ledger.filters.BallotRecorded(electionId));
  let previousHead = ZeroHash;
  const blockView = [];
  for (const log of eventLogs) {
    const event = log.args;
    const expectedHead = solidityPackedKeccak256(
      ["bytes32", "bytes32", "uint256", "bytes32", "bytes32", "bytes32"],
      [
        previousHead,
        event.electionId,
        event.index,
        event.ballotHash,
        event.nullifier,
        keccak256(event.ciphertext),
      ],
    );
    if (event.chainHead !== expectedHead) throw new Error(`Chain-head mismatch at ballot ${event.index}`);
    previousHead = event.chainHead;
    const block = await provider.getBlock(log.blockNumber);
    if (!block) throw new Error(`Block ${log.blockNumber} is unavailable`);
    blockView.push({
      index: event.index.toString(),
      ballotHash: event.ballotHash,
      chainHead: event.chainHead,
      blockNumber: block.number,
      blockHash: block.hash,
      parentHash: block.parentHash,
      timestamp: block.timestamp,
    });
  }

  process.stdout.write(`${JSON.stringify({
    rpcUrl,
    chainId: network.chainId.toString(),
    contractAddress: await ledger.getAddress(),
    deploymentGas: deploymentReceipt.gasUsed.toString(),
    electionId,
    ballotCount: eventLogs.length,
    ciphertextLengthBytes: ballots[0]?.ciphertext.length / 2 - 1,
    ballotSetHash,
    chainHead: previousHead,
    tallyHash: await ledger.tallyHash(electionId),
    blockView,
  }, null, 2)}\n`);
} finally {
  provider.destroy();
}
