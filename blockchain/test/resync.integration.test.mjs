import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import {
  ContractFactory,
  JsonRpcProvider,
  hexlify,
  keccak256,
  sha256,
  solidityPackedKeccak256,
  toUtf8Bytes,
  ZeroHash,
} from "ethers";

const artifactPath = fileURLToPath(new URL("../artifacts/contracts/EVoteLedger.sol/EVoteLedger.json", import.meta.url));
let firstNode;
let secondNode;

async function reservePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function startNode() {
  const port = await reservePort();
  const node = spawn(
    process.execPath,
    [
      fileURLToPath(new URL("../node_modules/hardhat/dist/src/cli.js", import.meta.url)),
      "node",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    {
      stdio: "ignore",
      windowsHide: true,
      cwd: path.dirname(fileURLToPath(new URL("../package.json", import.meta.url))),
    },
  );
  const rpcUrl = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (node.exitCode !== null || node.signalCode !== null) throw new Error("Hardhat node exited before readiness");
    try {
      const provider = new JsonRpcProvider(rpcUrl);
      await provider.getNetwork();
      return { node, provider, rpcUrl };
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error("Hardhat node did not become ready");
}

async function stopNode(node) {
  if (!node || node.exitCode !== null || node.signalCode !== null) return;
  node.kill();
  await new Promise((resolve) => {
    const timeout = setTimeout(resolve, 5_000);
    node.once("exit", () => {
      clearTimeout(timeout);
      resolve();
    });
  });
}

after(async () => {
  await stopNode(firstNode);
  await stopNode(secondNode);
});

test("chain reset, degraded status, fresh registration, re-anchor and verification", async () => {
  const first = await startNode();
  firstNode = first.node;
  const artifact = JSON.parse(readFileSync(artifactPath, "utf8"));
  const signer = await first.provider.getSigner(0);
  const oldLedger = await (await new ContractFactory(artifact.abi, artifact.bytecode, signer).deploy()).waitForDeployment();
  const oldAddress = await oldLedger.getAddress();

  const electionId = keccak256(toUtf8Bytes("resync-election"));
  await (await oldLedger.registerElection(electionId)).wait();
  const ballots = [1, 2, 3].map((value) => {
    const ciphertext = hexlify(Buffer.alloc(384, value));
    return {
      ciphertext,
      ballotHash: sha256(ciphertext),
      nullifier: keccak256(toUtf8Bytes(`resync-nullifier-${value}`)),
    };
  });
  await (await oldLedger.closeElection(electionId, ballots.length)).wait();
  await (await oldLedger.recordBallots(
    electionId,
    ballots.map((_, index) => index),
    ballots.map((ballot) => ballot.ballotHash),
    ballots.map((ballot) => ballot.nullifier),
    ballots.map((ballot) => ballot.ciphertext),
  )).wait();
  assert.equal(await oldLedger.ballotsRecorded(electionId), 3n);
  const oldDeploymentBlock = await first.provider.getBlock(1);

  await stopNode(firstNode);
  first.provider.destroy();

  const second = await startNode();
  secondNode = second.node;
  const newSigner = await second.provider.getSigner(0);
  const newLedger = await (await new ContractFactory(artifact.abi, artifact.bytecode, newSigner).deploy()).waitForDeployment();
  const newAddress = await newLedger.getAddress();
  assert.equal(newAddress, oldAddress, "local redeploy may reuse the deterministic contract address");
  assert.equal(await newLedger.electionRegistered(electionId), false, "fresh chain has no registered elections");
  const newDeploymentBlock = await second.provider.getBlock(1);
  assert.notEqual(newDeploymentBlock?.hash, oldDeploymentBlock?.hash, "fresh chain deployment block differs");

  await (await newLedger.registerElection(electionId)).wait();
  assert.equal(await newLedger.electionRegistered(electionId), true);
  await (await newLedger.closeElection(electionId, ballots.length)).wait();

  const permuted = [ballots[2], ballots[0], ballots[1]];
  await (await newLedger.recordBallots(
    electionId,
    permuted.map((_, index) => index),
    permuted.map((ballot) => ballot.ballotHash),
    permuted.map((ballot) => ballot.nullifier),
    permuted.map((ballot) => ballot.ciphertext),
  )).wait();

  const tallyHash = sha256(toUtf8Bytes("resynced-tally"));
  await (await newLedger.anchorTally(electionId, tallyHash)).wait();
  assert.equal(await newLedger.electionFinalized(electionId), true);
  assert.equal(await newLedger.tallyHash(electionId), tallyHash);
  assert.equal(await newLedger.ballotsRecorded(electionId), 3n);

  let previousHead = ZeroHash;
  for (let index = 0; index < permuted.length; index++) {
    const ballot = permuted[index];
    previousHead = solidityPackedKeccak256(
      ["bytes32", "bytes32", "uint256", "bytes32", "bytes32", "bytes32"],
      [
        previousHead,
        electionId,
        BigInt(index),
        ballot.ballotHash,
        ballot.nullifier,
        keccak256(ballot.ciphertext),
      ],
    );
  }
  assert.equal(await newLedger.chainHead(electionId), previousHead);
  second.provider.destroy();
});
