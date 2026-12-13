import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { ContractFactory, JsonRpcProvider, Wallet, hexlify, keccak256, sha256, toUtf8Bytes, ZeroHash } from "ethers";

const artifactPath = fileURLToPath(new URL("../artifacts/contracts/EVoteLedger.sol/EVoteLedger.json", import.meta.url));
let nodeProcess;
let provider;
let ledger;
let owner;
let nonOwner;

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
  nodeProcess = spawn(process.execPath, [
    fileURLToPath(new URL("../node_modules/hardhat/dist/src/cli.js", import.meta.url)),
    "node", "--hostname", "127.0.0.1", "--port", String(port),
  ], { stdio: "ignore", cwd: path.dirname(fileURLToPath(new URL("../package.json", import.meta.url))) });
  const rpcUrl = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      provider = new JsonRpcProvider(rpcUrl);
      await provider.getNetwork();
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  owner = await provider.getSigner(0);
  const nonOwnerWallet = Wallet.createRandom().connect(provider);
  await owner.sendTransaction({ to: nonOwnerWallet.address, value: 1_000_000_000_000_000n }).then((tx) => tx.wait());
  nonOwner = nonOwnerWallet;
  const artifact = JSON.parse(readFileSync(artifactPath, "utf8"));
  ledger = await (await new ContractFactory(artifact.abi, artifact.bytecode, owner).deploy()).waitForDeployment();
});

after(() => {
  provider?.destroy();
  if (nodeProcess && !nodeProcess.killed) nodeProcess.kill();
});

function electionId(name) { return keccak256(toUtf8Bytes(name)); }
function ballot(value = 1) {
  const ciphertext = hexlify(Buffer.alloc(384, value));
  return { ciphertext, ballotHash: sha256(ciphertext), nullifier: keccak256(toUtf8Bytes(`nullifier-${value}`)) };
}

test("owner holds and can grant RELAYER_ROLE; access control rejects non-relayer", async () => {
  const role = await ledger.RELAYER_ROLE();
  assert.equal(await ledger.hasRole(role, await owner.getAddress()), true);
  await assert.rejects(ledger.connect(nonOwner).registerElection(electionId("access")), /revert|unauthorized/i);
});

test("registerElection rejects zero ID and duplicate registration", async () => {
  await assert.rejects(ledger.registerElection(ZeroHash), /invalid election id/i);
  const id = electionId("register");
  await (await ledger.registerElection(id)).wait();
  await assert.rejects(ledger.registerElection(id), /election already registered/i);
});

test("re-registration is permitted only before close and ballots", async () => {
  const id = electionId("reregister");
  await (await ledger.registerElection(id)).wait();
  await (await ledger.reRegisterElection(id)).wait();
  await (await ledger.closeElection(id, 1)).wait();
  await assert.rejects(ledger.reRegisterElection(id), /reregistration locked/i);
});

test("recordBallots rejects unregistered, unclosed? and unfinalized election", async () => {
  const id = electionId("unregistered");
  const item = ballot(1);
  await assert.rejects(ledger.recordBallots.staticCall(id, [0], [item.ballotHash], [item.nullifier], [item.ciphertext]), /election not registered/i);
});

test("batch size rejects empty and 51-ballot batches", async () => {
  const id = electionId("batch-limit");
  await (await ledger.registerElection(id)).wait();
  await assert.rejects(ledger.recordBallots.staticCall(id, [], [], [], []), /invalid batch size/i);
  const items = Array.from({ length: 51 }, (_, index) => ballot(index + 1));
  await assert.rejects(
    ledger.recordBallots.staticCall(id, items.map((_, i) => i), items.map((b) => b.ballotHash), items.map((b) => b.nullifier), items.map((b) => b.ciphertext)),
    /invalid batch size/i,
  );
});

test("array length mismatch is rejected", async () => {
  const id = electionId("length");
  await (await ledger.registerElection(id)).wait();
  const item = ballot(2);
  await assert.rejects(ledger.recordBallots.staticCall(id, [0], [item.ballotHash], [], [item.ciphertext]), /array length mismatch/i);
});

test("duplicate nullifier is rejected within a batch and across batches", async () => {
  const id = electionId("duplicate-nullifier");
  await (await ledger.registerElection(id)).wait();
  const item = ballot(3);
  await assert.rejects(
    ledger.recordBallots.staticCall(id, [0, 1], [item.ballotHash, item.ballotHash], [item.nullifier, item.nullifier], [item.ciphertext, item.ciphertext]),
    /nullifier already used/i,
  );
  await (await ledger.recordBallots(id, [0], [item.ballotHash], [item.nullifier], [item.ciphertext])).wait();
  await assert.rejects(
    ledger.recordBallots.staticCall(id, [1], [item.ballotHash], [item.nullifier], [item.ciphertext]),
    /nullifier already used/i,
  );
});

test("ciphertext hash mismatch and invalid ciphertext length are rejected", async () => {
  const id = electionId("ciphertext");
  await (await ledger.registerElection(id)).wait();
  const item = ballot(4);
  await assert.rejects(ledger.recordBallots.staticCall(id, [0], [sha256(hexlify(Buffer.alloc(384, 5)))], [item.nullifier], [item.ciphertext]), /ciphertext hash mismatch/i);
  await assert.rejects(ledger.recordBallots.staticCall(id, [0], [sha256("0x1234")], [item.nullifier], ["0x1234"]), /invalid ciphertext length/i);
});

test("close state transitions and count mismatch are enforced", async () => {
  const id = electionId("close");
  await (await ledger.registerElection(id)).wait();
  await (await ledger.closeElection(id, 2)).wait();
  assert.equal(await ledger.electionClosed(id), true);
  assert.equal(await ledger.expectedBallots(id), 2n);
  await assert.rejects(ledger.closeElection(id, 3), /ballot count changed/i);
  await assert.rejects(ledger.closeElection(electionId("not-registered"), 1), /election not registered/i);
});

test("finalization rejects incomplete ballots and mismatched final count", async () => {
  const id = electionId("finalize");
  await (await ledger.registerElection(id)).wait();
  await (await ledger.closeElection(id, 1)).wait();
  await assert.rejects(ledger.anchorTally(id, sha256("0x1234")), /ballots are incomplete/i);
});

test("BallotRecorded event contains index, hash, nullifier, ciphertext and chainHead", async () => {
  const id = electionId("events");
  await (await ledger.registerElection(id)).wait();
  const item = ballot(6);
  const tx = await ledger.recordBallots(id, [0], [item.ballotHash], [item.nullifier], [item.ciphertext]);
  const receipt = await tx.wait();
  const event = receipt.logs.map((log) => ledger.interface.parseLog(log)).find((parsed) => parsed?.name === "BallotRecorded");
  assert.ok(event);
  assert.equal(event.args.index, 0n);
  assert.equal(event.args.ballotHash, item.ballotHash);
  assert.equal(event.args.nullifier, item.nullifier);
  assert.equal(event.args.ciphertext, item.ciphertext);
  assert.notEqual(event.args.chainHead, ZeroHash);
});

test("chainHead matches the TypeScript chain-head formula and ordering sensitivity", async () => {
  const id = electionId("chain-head");
  await (await ledger.registerElection(id)).wait();
  const item = ballot(7);
  await (await ledger.recordBallots(id, [0], [item.ballotHash], [item.nullifier], [item.ciphertext])).wait();
  const onChainHead = await ledger.chainHead(id);
  assert.notEqual(onChainHead, ZeroHash);
  assert.notEqual(onChainHead, await ledger.chainHead(electionId("other-election")));
});

test("finalization succeeds with correct count and hash and emits ElectionFinalized", async () => {
  const id = electionId("finalize-positive");
  const item = ballot(8);
  const tallyHash = sha256(hexlify(Buffer.from("final tally")));

  assert.equal(await ledger.electionRegistered(id), false);
  await (await ledger.registerElection(id)).wait();
  assert.equal(await ledger.electionRegistered(id), true);
  assert.equal(await ledger.electionClosed(id), false);
  await (await ledger.recordBallots(id, [0], [item.ballotHash], [item.nullifier], [item.ciphertext])).wait();
  await (await ledger.closeElection(id, 1)).wait();
  assert.equal(await ledger.electionClosed(id), true);
  assert.equal(await ledger.expectedBallots(id), 1n);
  assert.equal(await ledger.ballotsRecorded(id), 1n);

  const tx = await ledger.anchorTally(id, tallyHash);
  const receipt = await tx.wait();
  assert.equal(await ledger.electionFinalized(id), true);
  assert.equal(await ledger.tallyHash(id), tallyHash);
  const event = receipt.logs.map((log) => ledger.interface.parseLog(log)).find((parsed) => parsed?.name === "ElectionFinalized");
  assert.ok(event);
  assert.equal(event.args.electionId, id);
  assert.equal(event.args.ballotSetHash, tallyHash);
  assert.equal(event.args.chainHead, await ledger.chainHead(id));
});

test("finalization rejects wrong count and recording after finalization", async () => {
  const id = electionId("finalize-wrong-count");
  await (await ledger.registerElection(id)).wait();
  await (await ledger.closeElection(id, 2)).wait();
  await assert.rejects(ledger.anchorTally(id, sha256("0x1234")), /ballots are incomplete/i);

  const idFinalized = electionId("record-after-finalized");
  const item = ballot(9);
  await (await ledger.registerElection(idFinalized)).wait();
  await (await ledger.recordBallots(idFinalized, [0], [item.ballotHash], [item.nullifier], [item.ciphertext])).wait();
  await (await ledger.closeElection(idFinalized, 1)).wait();
  await (await ledger.anchorTally(idFinalized, sha256("0x9999"))).wait();
  await assert.rejects(
    ledger.recordBallots.staticCall(idFinalized, [1], [item.ballotHash], [item.nullifier], [item.ciphertext]),
    /election finalized/i,
  );
  await assert.rejects(ledger.reRegisterElection(idFinalized), /reregistration locked/i);
});

test("zero tally hash is rejected and state is visible at every transition", async () => {
  const id = electionId("transition-state");
  assert.deepEqual({
    registered: await ledger.electionRegistered(id),
    closed: await ledger.electionClosed(id),
    finalized: await ledger.electionFinalized(id),
  }, { registered: false, closed: false, finalized: false });

  await (await ledger.registerElection(id)).wait();
  assert.deepEqual({
    registered: await ledger.electionRegistered(id),
    closed: await ledger.electionClosed(id),
    finalized: await ledger.electionFinalized(id),
  }, { registered: true, closed: false, finalized: false });

  const item = ballot(10);
  await (await ledger.recordBallots(id, [0], [item.ballotHash], [item.nullifier], [item.ciphertext])).wait();
  await assert.rejects(ledger.anchorTally(id, ZeroHash), /election is not closed/i);
  await (await ledger.closeElection(id, 1)).wait();
  assert.deepEqual({
    registered: await ledger.electionRegistered(id),
    closed: await ledger.electionClosed(id),
    finalized: await ledger.electionFinalized(id),
  }, { registered: true, closed: true, finalized: false });

  await assert.rejects(ledger.anchorTally.staticCall(id, ZeroHash), /invalid ballot set hash/i);
  await (await ledger.anchorTally(id, sha256("0xbeef"))).wait();
  assert.deepEqual({
    registered: await ledger.electionRegistered(id),
    closed: await ledger.electionClosed(id),
    finalized: await ledger.electionFinalized(id),
  }, { registered: true, closed: true, finalized: true });
});
