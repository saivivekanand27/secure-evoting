# Phase 2–6 Test Traceability

## Source limitation

The phase documents in this repository do not contain itemized “TESTING” sections. [PHASE_LOG.md](./PHASE_LOG.md) records implementation and handoff requirements; [PHASE2_PLAN.md](./PHASE2_PLAN.md), [PHASE3_PLAN.md](./PHASE3_PLAN.md), and [PHASE5_PLAN.md](./PHASE5_PLAN.md) list risks and test work at a high level. Phase 4 has no separate plan document. This matrix therefore maps the explicit requirements and risks available in those files to the tests that exist; it cannot claim traceability to an absent, itemized test catalog.

## Traceability matrix

| Phase / requirement | Verification in repository | Coverage status |
|---|---|---|
| Phase 2: effective election states and start/end boundaries | [`electionStatus.test.ts`](../server/src/__tests__/electionStatus.test.ts) | Covered: lifecycle boundaries and the SQL-filter builder are checked against the status resolver. |
| Phase 2: concurrent lifecycle changes, candidate/eligibility edits, cross-election IDORs, upload MIME validation, stale photo caching, and filtered pagination | [`phase2Regression.test.ts`](../server/src/__tests__/phase2Regression.test.ts) | Covered: concurrent transition/edit behavior, cross-election candidate isolation, magic-byte upload rejection, private non-cacheable photos with changing validators, and filtered pagination are exercised against PostgreSQL. |
| Phase 2: audit trail and secret handling | [`phase2Regression.test.ts`](../server/src/__tests__/phase2Regression.test.ts), [`adminSecurity.test.ts`](../server/src/__tests__/adminSecurity.test.ts), [`securityPrivacy.test.ts`](../server/src/__tests__/securityPrivacy.test.ts) | Covered: election, candidate/photo, eligibility, lifecycle, and unblock actions are audited; tests verify audit metadata excludes voter email/password and logger redaction protects face, OTP, credential, and identity fields. |
| Phase 3: encrypted face templates, integrity, and voter/model binding | [`faceEncryption.test.ts`](../server/src/__tests__/faceEncryption.test.ts) | Covered for template round-trip, tamper detection, and AAD binding. |
| Phase 3: challenge-based enrollment/verification, replay rejection, quality failures, duplicate-face handling, and response privacy | [`face.test.ts`](../server/src/__tests__/face.test.ts), [`faceMatching.test.ts`](../server/src/__tests__/faceMatching.test.ts), [`securityPrivacy.test.ts`](../server/src/__tests__/securityPrivacy.test.ts) | Covered: enrollment/verification success and failure responses omit frame/template data; duplicate-face events omit those payloads; the configured logger redaction is exercised with sensitive request fields. |
| Phase 3: service contract, decoding, alignment, quality, security, and local position guidance | [`tests/`](../face-service/tests/) | Covered by the Python test modules for those components; live model calibration and camera/browser behavior are outside these unit tests. |
| Phase 3: active liveness/PAD | No test; explicitly deferred in the phase log. | Not implemented by design. Screen-displayed photo spoofing remains a documented limitation. |
| Phase 4: OTP delivery, retry, one-time face-attempt consumption, atomic guessing limits, and grant issuance | [`otp.test.ts`](../server/src/__tests__/otp.test.ts), [`auth.test.ts`](../server/src/__tests__/auth.test.ts) | Covered by service/API tests, including concurrent OTP guesses and concurrent use of one face attempt. |
| Phase 4: risk engine, signal collection, strong-auth route gates, fail-closed behavior, and grant policy values | [`riskEngine.test.ts`](../server/src/__tests__/riskEngine.test.ts), [`signalCollector.test.ts`](../server/src/__tests__/signalCollector.test.ts), [`riskRoutes.test.ts`](../server/src/__tests__/riskRoutes.test.ts), [`riskGate.test.ts`](../server/src/__tests__/riskGate.test.ts), [`riskGateFailClosed.test.ts`](../server/src/__tests__/riskGateFailClosed.test.ts), [`otp.test.ts`](../server/src/__tests__/otp.test.ts) | Covered: score boundaries, signal and route behavior, fail-closed behavior, LOW/MEDIUM grant durations, OTP validity/attempt limits, and the configurable LOW grant TTL are verified by tests. |
| Phase 4: voter-facing risk privacy, hashed network identifiers, admin event visibility, and audited unblocking | [`securityPrivacy.test.ts`](../server/src/__tests__/securityPrivacy.test.ts), [`adminSecurity.test.ts`](../server/src/__tests__/adminSecurity.test.ts) | Covered: voter assurance redaction, hashed IP storage, admin event visibility, audited unblock, and logger redaction of sensitive identity/authentication fields are tested. |
| Phase 5: blind-signature correctness, sealed keys, and status-based custody | [`phase5Crypto.test.ts`](../server/src/__tests__/phase5Crypto.test.ts) | Covered for RFC 9474 sign/finalize/verify, private-key sealing, and custody status guards. |
| Phase 5: single-use grant and authorization under concurrency; idempotency and different-credential rejection | [`phase5Authorization.test.ts`](../server/src/__tests__/phase5Authorization.test.ts) | Covered: parallel distinct requests produce one participation and consume one grant; repeat of the winning blinded message is idempotent. |
| Phase 5: anonymous cast, same-credential race/replay, encryption, aggregate tally, and close-vs-cast serialization | [`phase5Voting.test.ts`](../server/src/__tests__/phase5Voting.test.ts) | Covered: one parallel cast wins, replay is rejected, ciphertext hides the choice, tally is aggregate, successful cast emits no security event, and close/cast is serialized. |
| Phase 5: identity-to-ballot relation graph; coarse Election hub exception; hour-only ballot/participation timestamps | [`phase5Privacy.test.ts`](../server/src/__tests__/phase5Privacy.test.ts) | Covered by DMMF relation-graph traversal excluding Election and DateTime-field assertions. |
| Phase 5: ballot-side import restrictions and anonymous cast route isolation from session, IP/body logging, and identity | [`phase5Privacy.test.ts`](../server/src/__tests__/phase5Privacy.test.ts), [`.eslintrc.cjs`](../server/.eslintrc.cjs) | Covered by lint-rule configuration checks, route middleware-order assertions, and a valid-session-cookie request that cannot authenticate or persist request identity/body data. ESLint stdin verification confirms the blockchain override rejects an auth-service import. |
| Phase 5: voter UI, credential persistence/resume, randomized cast delay, complete end-to-end flows | [`votingCrypto.test.ts`](../client/src/__tests__/votingCrypto.test.ts), [`voteResume.test.tsx`](../client/src/__tests__/voteResume.test.tsx) | Automated UI coverage: credential recovery across a remount and configured randomized delay are tested. The user also completed the eight-step real-camera manual journey; all checks passed (details below). |
| Phase 6: full ciphertext event anchoring, persisted CSPRNG permutation, active AnchorWorker batches, response-loss recovery, and integrity checks | [`blockchainAnchor.test.ts`](../server/src/__tests__/blockchainAnchor.test.ts), [`rpc.integration.test.mjs`](../blockchain/test/rpc.integration.test.mjs), [`simulate-election.ts`](../server/scripts/simulate-election.ts) | Covered: service tests verify 384-byte payloads, response-loss recovery, persisted random ordering, and active-election worker batching; the self-starting JSON-RPC test verifies events, linked heads, metadata, batch cap, duplicate-nullifier rejection, bad-hash rejection and gas. The 50-voter chain simulation detects a post-anchor database ciphertext edit and verifies integrity after restoration. |
| Phase 6: admin integrity/block view and ciphertext privacy boundary | [`blockchainLedgerView.test.tsx`](../client/src/__tests__/blockchainLedgerView.test.tsx) | Covered: verified and mismatched UI states render, block/parent metadata is shown, and ciphertext is not present in the view model or rendered content. |

## Validation state

- Server: 123 tests across 24 files pass, including the real database/Hardhat restart-and-resync integration test; client: 50 tests across 11 files pass; face-service: 6 pytest tests pass; Hardhat: 15 contract unit tests plus 2 self-starting JSON-RPC integration tests pass. No tests were skipped in the validation run.
- Server/client lint and type checks pass; the deployment/resync scripts and integration test also pass a direct TypeScript check. Both production builds pass. Face-service Ruff and mypy checks pass.
- `npm run simulate:election -- --voters 50 --chain` passed against a disposable PostgreSQL database and a temporary local Hardhat chain: 50 credentials, 40 ballots, 40 duplicate rejections, tamper mismatch detected, restored integrity verified, tally split 20/20.
- `prisma migrate deploy` applied all five migrations to a newly created disposable database, and `prisma migrate diff` reported `No difference detected`. The verified `evoting_db` was not migrated or used for resync testing.
- The E2E preparation script was exercised against the isolated test database and produced four active elections with two candidates, one eligible voter, election keys, and 24 audit entries; temporary fixtures were removed.
- `server/.env` now explicitly sets `LOW_RISK_GRANT_TTL_MINUTES=15`; the server was restarted and its health checks passed after the manual grant-expiry scenario.
- The user reported all eight manual E2E checks passed: registration/face enrollment; E2E preparation; Election A vote and ballot reference; repeat-vote rejection; Election B refresh/resume; Election C expired-grant re-verification; Election D close-before-submit rejection; and Election A close/tally showing one vote.
- The contract, server RPC anchoring/integrity service, admin linked-block view, deployment script, and local node orchestration are present. The server requires `BLOCKCHAIN_ENABLED=true` and a local deployment address/operator key in `server/.env`; it remains opt-in by default. The Phase 6 gap list is closed below.

## Manual E2E Acceptance (2026-12-08)

| Check | Result |
|---|---|
| Register voter and enroll face | PASS |
| Run `e2e:prepare` | PASS |
| Election A: face verification, OTP, vote, ballot reference shown | PASS |
| Election A: repeat vote rejected (no Vote button) | PASS |
| Election B: refresh during anonymous submission resumes and finishes | PASS |
| Election C: expired grant asks for verification again | PASS |
| Election D: submission after admin closes election rejected clearly | PASS |
| Close and tally Election A | PASS — one vote |

These are user-reported manual browser results, not automated browser test results.

## Phase 6 Hardhat RPC and Implementation Validation

| Item | Result |
|---|---|
| Pinned versions | Hardhat 3.24.0; Solidity 0.8.39; ethers 6.17.0; OpenZeppelin Contracts 5.6.1 |
| Compile | PASS — `npm run compile`; Solidity 0.8.39, EVM target `osaka` |
| Contract unit tests | PASS — 15 tests |
| Real-node integration | PASS — 2 Hardhat tests; each starts its own random-port node. The server integration test additionally uses a disposable PostgreSQL database and proves deployment, publish/cast/tally/verify, same-port fresh-chain restart, degraded status, database-backed resync, re-verification, and idempotent second resync |
| Deploy and call | PASS — root `npm run chain:deploy` deploys and records the deployment in `ChainDeployment`; contract address and block identity are not copied into `.env` |
| 1-ballot transaction | 120,293 gas |
| 10-ballot batch | 490,836 gas |
| 25-ballot batch | 1,108,385 gas |
| 50-ballot batch | 2,137,877 gas (3.56% of 60,000,000 local block limit) |
| Block metadata | RPC integration reads block hash, parent hash and timestamp and verifies parent hash equals the previous block hash |
| Contract payload | Each event includes the complete 384-byte ciphertext; storage contains only flags, counters and hashes |
| Maximum batch | `MAX_BATCH_SIZE = 50`; `ANCHOR_MAX_BATCH_SIZE = 50` |

The gas values are local Hardhat EDR measurements, not public-chain or L2 fee estimates. See [`blockchain/README.md`](../blockchain/README.md) for toolchain rationale, local run/deploy instructions, and the dev-only dependency audit justification.

## Phase 6 Coverage Closure

- **Crash recovery:** [blockchainAnchor.test.ts](../server/src/__tests__/blockchainAnchor.test.ts) covers crash after claim, transaction mined before DB update, dropped transaction, and nullifier pre-check before resubmission.
- **Worker concurrency:** [blockchainAnchor.test.ts](../server/src/__tests__/blockchainAnchor.test.ts) runs two workers concurrently and proves the atomic `FOR UPDATE SKIP LOCKED` claim prevents overlap and duplicate ballot batches.
- **Chain reset and resync:** [chainResync.integration.test.ts](../server/src/__tests__/chainResync.integration.test.ts) exercises the real database-backed CLI with a real Hardhat node on a random port, verifies the reset is degraded, checks the old deployment becomes INVALID and the new deployment ACTIVE, checks ElectionChain and AnchorBatch linkage, verifies again, and runs resync a second time without creating another deployment. [chain-resync.ts](../server/scripts/chain-resync.ts) deploys on a detected reset, uses `registerElection` on the fresh contract, supersedes old batches without deleting them, preserves the stored shuffle, re-anchors and finalizes CLOSED elections. The ledger reloads the ACTIVE database deployment for each operation and health check; `CHAIN_CONTRACT_ADDRESS` is bootstrap-only. The resync/deploy CLIs refuse the verified `evoting_db`.
- **Finalization rules:** [EVoteLedger.unit.test.mjs](../blockchain/test/EVoteLedger.unit.test.mjs) covers positive finalization and `ElectionFinalized`, wrong count, zero hash, recording after finalization, re-registration after finalization, and state at every transition.
- **Seven tamper classes:** [blockchainAnchor.test.ts](../server/src/__tests__/blockchainAnchor.test.ts) contains separate checks for database ciphertext/ciphertextHash tamper, nullifier tamper, missing on-chain/DB records, event index/chainHead inconsistency, contract chainHead mismatch, and final tallyHash mismatch. Each mismatch test restores the original data and verifies integrity again.

## Final Phase 6 Validation and Demo Status (2026-12-14)

### Final automated validation

| Area | Result |
|---|---|
| Server tests | PASS — 123 tests across 24 files; no skips |
| Client tests | PASS — 50 tests across 11 files |
| Face-service tests | PASS — 6 pytest tests |
| Hardhat tests | PASS — 15 contract unit tests and 2 self-starting integration tests (17 total) |
| Real PostgreSQL + Hardhat restart/resync integration | PASS — included in the server suite; uses a disposable PostgreSQL database and a real Hardhat node. It verifies degraded status after a same-port fresh-chain restart, successful resync and verification, new ACTIVE/old INVALID deployment state, election/batch linkage, and idempotent second resync. |
| Lint and type checks | PASS — server/client lint and type checks, direct TypeScript checks for deployment/resync scripts and the integration test, plus face-service Ruff and mypy |
| Production builds | PASS — server and client builds |
| Migrations | PASS — all five migrations applied with `prisma migrate deploy` to a newly created disposable database; `prisma migrate diff` reported `No difference detected`. No migration was run against `evoting_db`. |
| 50-voter chain simulation | PASS — `npm run simulate:election -- --voters 50 --chain`: 50 credentials, 40 ballots, 40 duplicate rejections; tampering produced a mismatch, restoration verified successfully, and the tally split was 20/20. Run against a disposable database and temporary local Hardhat chain. |

### Manual Phase 6 demo

| Step | Check | Result and evidence |
|---|---|---|
| 1 | Stack, node, deploy, and environment setup | PASS — user-reported manual result |
| 2 | Publish election and show registration transaction | PASS — user-reported manual result |
| 3 | Cast vote and anchor batch using “Process pending now” | PASS — user-reported manual result |
| 4 | Batch drawer and chain view show linked hashes | PASS — user-reported manual result |
| 5 | Close election and show finalization | PASS — user-reported manual result |
| 6 | Verify integrity; all 8 checks pass | PASS — user-reported manual result |
| 7 | Run `chain:tamper`; verification reports MISMATCH and names the failing check | PASS — user-reported manual result |
| 8 | Run `chain:tamper --restore`; verification reports VERIFIED | PASS — user-reported manual result |
| 9 | Restart Hardhat node on the same port | **Not manually demonstrated.** Verified by the real PostgreSQL + Hardhat automated restart/resync integration test above. |
| 10 | Run `chain:resync` and verify recovery | **Not manually demonstrated.** Verified by the real PostgreSQL + Hardhat automated restart/resync integration test above, including the second idempotent resync. |

### Database safety and remaining scratch database

- The existing `evoting_db` and verified SNIST election were not modified, reset, migrated, or used for resync testing.
- The failed initial scratch database `evoting_chain_resync_test_4a4339ce` remains after a partial migration attempt. It requires separate cleanup consideration; no database was deleted or cleaned up.
- The successful validation database `evoting_chain_resync_test_97c474e2` was disposable and used for migration, integration, and simulation validation. It is separate from `evoting_db`.
