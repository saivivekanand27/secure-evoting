# EVoteLedger

This package contains the Solidity ledger and a local Hardhat RPC integration environment. It anchors ballots only after an election is closed. Ballot ciphertext is emitted in `BallotRecorded` event data and is not stored in contract state. Contract state is limited to election closure/count state, nullifier-used flags, counters, and hashes.

Each event carries the full 384-byte RSA-OAEP ciphertext, its SHA-256 hash, the election-scoped nullifier, sequential index, and the linked `chainHead`. The chain head is `keccak256(abi.encodePacked(previousHead, electionId, index, ballotHash, nullifier, keccak256(ciphertext)))`. The index order is shuffled deterministically from the election ID and ballot-set hash so retries after partial batches reproduce the same order. No voter identity, grant, candidate choice, or IP is submitted.

## Pinned toolchain

- Node.js `>=22` (validated on Node.js `v24.12.0`)
- Hardhat `3.24.0`
- Solidity compiler `0.8.39` (EVM target `osaka`)
- ethers `6.17.0`
- OpenZeppelin Contracts `5.6.1`
- `MAX_BATCH_SIZE` and server `ANCHOR_MAX_BATCH_SIZE`: `50`

Hardhat 3 was selected over Hardhat 2 because this project already uses modern ESM and runs on Node 24: Hardhat 3 accepts an ESM `hardhat.config.js` directly, and the integration suite uses Node's built-in test runner without a Mocha/Hardhat in-process network. Its CLI, npm scripts, and HTTP JSON-RPC client were exercised on Windows, avoiding Unix-only shell orchestration. Hardhat 2 can run on Windows too, but would add a legacy config/test-plugin setup without improving compatibility for this Node 24 ESM project.

## Local RPC workflow

Use two terminals from `blockchain/`:

```powershell
npm install
npm run node
```

The node is a separate process listening at `http://127.0.0.1:8545` (chain ID `31337`). In the second terminal:

```powershell
npm test
npm run deploy:local
npm run demo
```

`npm test` compiles the contract, then connects over HTTP JSON-RPC to the separately running node. It deploys the actual `EVoteLedger`, tests event bytes, sequential indices, nullifier uniqueness, tally anchoring and linked hashes, reads block `hash`, `parentHash` and `timestamp`, and measures actual transaction receipts. It fails unless connected to chain ID 31337. `npm run demo` generates synthetic RSA-OAEP ciphertexts, deploys to the same local-only chain, anchors a sample election, and prints a linked block view. It refuses to run on any other chain.

Run `npm run node` to start the local Hardhat chain, then run `npm run chain:deploy` from the repository root. Deployment identity is stored in the database; the ACTIVE `ChainDeployment` row is authoritative. The server needs `BLOCKCHAIN_ENABLED=true`, `CHAIN_RPC_URL=http://127.0.0.1:8545`, `CHAIN_ID=31337`, `RELAYER_PRIVATE_KEY` set to a local Hardhat account key, and `ANCHOR_MAX_BATCH_SIZE=50`. `CHAIN_CONTRACT_ADDRESS` is an optional first-run bootstrap only when no ACTIVE deployment exists; do not configure deployment block number/hash variables. Once a resync completes, the running server reloads the ACTIVE deployment from the database without an environment edit or restart. Use local Hardhat keys only on the local test chain.

## RPC integration and gas results

Measured on Windows with Node.js `v24.12.0`, Hardhat `3.24.0`, a separate Hardhat node over JSON-RPC, and the compiled `EVoteLedger`. Every row contains exactly 384 ciphertext bytes per ballot. Receipt gas includes calldata, SHA-256 and linked-hash work, the per-nullifier first-write SSTORE, counters and chain-head updates, and event emission.

The local block gas limit was `60,000,000`. A 50-ballot batch used `2,121,842` gas (**3.54%** of that limit), so `MAX_BATCH_SIZE = 50` is retained. The value configured for the API is `ANCHOR_MAX_BATCH_SIZE=50`; the server validates it cannot exceed the contract maximum.

| Ballots in one `recordBallots` transaction | Gas used |
|---:|---:|
| 1 | 115,577 |
| 10 | 484,041 |
| 25 | 1,098,125 |
| 50 | 2,121,842 |

These are local Hardhat EDR measurements, not public-chain or L2 fee estimates.

## Dependency audit

`npm audit` was run after installation. The direct `ethers` dependency uses patched `ws@8.23.1` via the package override. An unused direct `solc` npm dependency was removed; Hardhat downloads the configured compiler version, avoiding its vulnerable `tmp` dependency path.

| Advisory | Severity | Affected package/path | Runtime or dev tooling | Action |
|---|---|---|---|---|
| [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) — Zod memory exhaustion for oversized constrained collections | High (reported through three transitive dependency paths) | `hardhat` → `@nomicfoundation/hardhat-zod-utils` → `zod <4.6.6` | Dev tooling only; not included in the server or deployed contract runtime. It validates the locally maintained Hardhat configuration and CLI input. | Justified and isolated: the current Hardhat 3 dependency requires Zod `^3.23.8`, while the advisory fix is in Zod 4.6.6+. `npm audit fix --force` proposes downgrading to Hardhat 2.30.0, a breaking change. Forcing Zod 4 would violate Hardhat's peer range. No untrusted application request reaches this validator. Revisit when Hardhat publishes a compatible patched dependency. |

The remaining audit finding is confined to local development tooling; the contract and API runtime do not depend on Hardhat or Zod.
