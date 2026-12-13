import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { spawn } from "node:child_process";
import net from "node:net";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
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

let hardhatProcess;
let rpcUrl;
const artifactPath = fileURLToPath(new URL("../artifacts/contracts/EVoteLedger.sol/EVoteLedger.json", import.meta.url));
let provider;
let ledger;

before(async () => {
  const port = await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const selected = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(selected));
    });
  });
  rpcUrl = `http://127.0.0.1:${port}`;
  hardhatProcess = spawn(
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
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (hardhatProcess.exitCode !== null || hardhatProcess.signalCode !== null) {
      throw new Error("Hardhat node exited before becoming ready");
    }
    try {
      const response = await fetch(rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      });
      if (response.ok) {
        const result = await response.json();
        if (result.result === "0x7a69") {
          ready = true;
          break;
        }
      }
    } catch {
      // The node may need a short time to bind its randomly assigned port.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!ready) {
    throw new Error("Hardhat node did not become ready on its randomly assigned port");
  }
  provider = new JsonRpcProvider(rpcUrl);
  const network = await provider.getNetwork();
  assert.equal(network.chainId, 31337n, "integration tests require the local Hardhat chain");

  const artifact = JSON.parse(readFileSync(artifactPath, "utf8"));
  const signer = await provider.getSigner(0);
  const factory = new ContractFactory(artifact.abi, artifact.bytecode, signer);
  ledger = await factory.deploy();
  await ledger.waitForDeployment();
});

after(async () => {
  provider?.destroy();
  if (hardhatProcess && hardhatProcess.exitCode === null && hardhatProcess.signalCode === null) {
    hardhatProcess.kill();
    await new Promise((resolve) => {
      const timeout = setTimeout(resolve, 5_000);
      hardhatProcess.once("exit", () => {
        clearTimeout(timeout);
        resolve();
      });
    });
  }
});

test("uses a separate Hardhat JSON-RPC node and measures linked 384-byte ballot batches", async () => {
  const measurements = {};
  let observedBlock;

  for (const size of [1, 10, 25, 50]) {
    const electionId = keccak256(toUtf8Bytes(`rpc-integration-${size}`));
    await (await ledger.registerElection(electionId)).wait();
    const ballots = Array.from({ length: size }, (_, index) => {
      const ciphertext = hexlify(Buffer.alloc(384, (index % 254) + 1));
      return {
        ciphertext,
        ballotHash: sha256(ciphertext),
        nullifier: keccak256(toUtf8Bytes(`${electionId}-${index}`)),
      };
    });

    await (await ledger.closeElection(electionId, size)).wait();
    const receipt = await (
      await ledger.recordBallots(
        electionId,
        ballots.map((_, index) => index),
        ballots.map((ballot) => ballot.ballotHash),
        ballots.map((ballot) => ballot.nullifier),
        ballots.map((ballot) => ballot.ciphertext),
      )
    ).wait();

    const block = await provider.getBlock(receipt.blockNumber);
    const parent = await provider.getBlock(receipt.blockNumber - 1);
    assert.ok(block?.hash);
    assert.ok(block?.parentHash);
    assert.ok(parent?.hash);
    assert.equal(block.parentHash, parent.hash);
    assert.ok(receipt.gasUsed * 10n < block.gasLimit, "batch must use less than 10% of the local block gas limit");

    const events = receipt.logs
      .map((log) => ledger.interface.parseLog(log))
      .filter((parsed) => parsed?.name === "BallotRecorded");
    assert.equal(events.length, size);

    let previousHead = ZeroHash;
    for (let index = 0; index < size; index++) {
      const ballot = ballots[index];
      const event = events[index];
      assert.ok(ballot && event);
      assert.equal(event.args.electionId, electionId);
      assert.equal(event.args.index, BigInt(index));
      assert.equal(event.args.ballotHash, ballot.ballotHash);
      assert.equal(event.args.nullifier, ballot.nullifier);
      assert.equal(event.args.ciphertext, ballot.ciphertext);
      const expectedHead = solidityPackedKeccak256(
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
      assert.equal(event.args.chainHead, expectedHead);
      previousHead = expectedHead;
    }

    assert.equal(await ledger.ballotsRecorded(electionId), BigInt(size));
    assert.equal(await ledger.chainHead(electionId), previousHead);

    const ballotSetHash = sha256(toUtf8Bytes(`tally-${size}`));
    await (await ledger.anchorTally(electionId, ballotSetHash)).wait();
    assert.equal(await ledger.tallyHash(electionId), ballotSetHash);

    measurements[size] = {
      gasUsed: receipt.gasUsed.toString(),
      blockGasLimit: block.gasLimit.toString(),
      eventCount: events.length,
    };
    if (size === 50) {
      observedBlock = {
        number: block.number,
        hash: block.hash,
        parentHash: block.parentHash,
        timestamp: block.timestamp,
      };
    }
  }

  const cappedElection = keccak256(toUtf8Bytes("rpc-integration-cap"));
  await (await ledger.registerElection(cappedElection)).wait();
  await (await ledger.closeElection(cappedElection, 51)).wait();
  const tooMany = Array.from({ length: 51 }, (_, index) => ({
    ciphertext: hexlify(Buffer.alloc(384, (index % 254) + 1)),
    ballotHash: "",
    nullifier: keccak256(toUtf8Bytes(`cap-${index}`)),
  })).map((ballot) => ({ ...ballot, ballotHash: sha256(ballot.ciphertext) }));
  await assert.rejects(
    ledger.recordBallots.staticCall(
      cappedElection,
      tooMany.map((_, index) => index),
      tooMany.map((ballot) => ballot.ballotHash),
      tooMany.map((ballot) => ballot.nullifier),
      tooMany.map((ballot) => ballot.ciphertext),
    ),
    /invalid batch size/i,
  );
  assert.equal(await ledger.MAX_BATCH_SIZE(), 50n);

  const duplicateElection = keccak256(toUtf8Bytes("rpc-integration-duplicate-nullifier"));
  await (await ledger.registerElection(duplicateElection)).wait();
  const duplicateNullifier = keccak256(toUtf8Bytes("reused-nullifier"));
  const duplicateBallots = [1, 2].map((value) => {
    const ciphertext = hexlify(Buffer.alloc(384, value));
    return { ciphertext, ballotHash: sha256(ciphertext), nullifier: duplicateNullifier };
  });
  await (await ledger.closeElection(duplicateElection, duplicateBallots.length)).wait();
  await assert.rejects(
    ledger.recordBallots.staticCall(
      duplicateElection,
      duplicateBallots.map((_, index) => index),
      duplicateBallots.map((ballot) => ballot.ballotHash),
      duplicateBallots.map((ballot) => ballot.nullifier),
      duplicateBallots.map((ballot) => ballot.ciphertext),
    ),
    /nullifier already used/i,
  );
  assert.equal(await ledger.ballotsRecorded(duplicateElection), 0n);

  const hashMismatchElection = keccak256(toUtf8Bytes("rpc-integration-hash-mismatch"));
  await (await ledger.registerElection(hashMismatchElection)).wait();
  const invalidCiphertext = hexlify(Buffer.alloc(384, 3));
  await (await ledger.closeElection(hashMismatchElection, 1)).wait();
  await assert.rejects(
    ledger.recordBallots.staticCall(
      hashMismatchElection,
      [0],
      [sha256(hexlify(Buffer.alloc(384, 4)))],
      [keccak256(toUtf8Bytes("hash-mismatch-nullifier"))],
      [invalidCiphertext],
    ),
    /ciphertext hash mismatch/i,
  );

  console.log("RPC_INTEGRATION_RESULTS", JSON.stringify({
    rpcUrl,
    chainId: 31337,
    maxBatchSize: "50",
    measurements,
    block: observedBlock,
  }));
});
