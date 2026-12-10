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
| Phase 6: full ciphertext event anchoring, deterministic batch resume, ciphertext/hash/nullifier/index/chain-head integrity, and tally hash | [`blockchainAnchor.test.ts`](../server/src/__tests__/blockchainAnchor.test.ts), [`rpc.integration.test.mjs`](../blockchain/test/rpc.integration.test.mjs) | Covered: service tests verify full 384-byte payloads, partial-batch/RPC response-loss recovery, and mismatch rejection; separate-node JSON-RPC test verifies events, links, metadata, batch cap, duplicate-nullifier rejection, bad-hash rejection and gas. |
| Phase 6: admin integrity/block view and ciphertext privacy boundary | [`blockchainLedgerView.test.tsx`](../client/src/__tests__/blockchainLedgerView.test.tsx) | Covered: verified and mismatched UI states render, block/parent metadata is shown, and ciphertext is not present in the view model or rendered content. |

## Validation state

- Server: 103 tests across 23 files pass; client: 50 tests across 11 files pass; no tests were skipped. The face-service baseline remains 6 passing tests from the prior Phase 6 Step 0 validation; it was not rerun for this implementation change.
- Server/client lint and production build pass. Server and client type checks pass as part of the production builds.
- A new empty PostgreSQL test database was migrated, the full server suite passed against it, and migration diff reported `No difference detected`.
- The E2E preparation script was exercised against the isolated test database and produced four active elections with two candidates, one eligible voter, election keys, and 24 audit entries; temporary fixtures were removed.
- `server/.env` now explicitly sets `LOW_RISK_GRANT_TTL_MINUTES=15`; the server was restarted and its health checks passed after the manual grant-expiry scenario.
- The user reported all eight manual E2E checks passed: registration/face enrollment; E2E preparation; Election A vote and ballot reference; repeat-vote rejection; Election B refresh/resume; Election C expired-grant re-verification; Election D close-before-submit rejection; and Election A close/tally showing one vote.
- Phase 6 implementation is complete locally. The contract, server RPC anchoring/integrity service, admin linked-block view, deployment script, and local node orchestration are present. The server requires `BLOCKCHAIN_ENABLED=true` and a local deployment address/operator key in `server/.env`; it remains opt-in by default.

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
| Real-node integration | PASS — `npm test`; 1 passed, 0 failed, 0 skipped over JSON-RPC to a separately started Hardhat node |
| Deploy and call | PASS — `npm run deploy:local` deployed `EVoteLedger`; the RPC test reads `MAX_BATCH_SIZE = 50` |
| 1-ballot transaction | 115,577 gas |
| 10-ballot batch | 484,041 gas |
| 25-ballot batch | 1,098,125 gas |
| 50-ballot batch | 2,121,842 gas (3.54% of 60,000,000 local block limit) |
| Block metadata | RPC integration reads block hash, parent hash and timestamp and verifies parent hash equals the previous block hash |
| Contract payload | Each event includes the complete 384-byte ciphertext; storage contains only flags, counters and hashes |
| Maximum batch | `MAX_BATCH_SIZE = 50`; `ANCHOR_MAX_BATCH_SIZE = 50` |

The gas values are local Hardhat EDR measurements, not public-chain or L2 fee estimates. See [`blockchain/README.md`](../blockchain/README.md) for toolchain rationale, local run/deploy instructions, and the dev-only dependency audit justification.
