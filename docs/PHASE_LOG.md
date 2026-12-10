# Phase Log

## Phase 2 - Election Management, Candidates, and Eligibility

### Added
- Election DRAFT/PUBLISHED/CLOSED storage with server-derived DRAFT/SCHEDULED/ACTIVE/CLOSED effective status.
- Race-safe publish, unpublish, open-now, close, update, and delete transitions.
- Candidate CRUD, button-based reordering, magic-byte photo validation, and key-based local storage.
- Composite election/voter eligibility records with DRAFT/SCHEDULED editing rules.
- Admin voter search, status suspension/reactivation, audit log, and extended dashboard data.
- Voter read-only election and candidate views with 404-style visibility hiding.
- TanStack Query client pages, reusable controls, confirmation dialogs, tabs, and responsive tables.
- Demo seed for labeled DRAFT/SCHEDULED elections and demo voters.

### Tables
- `Election`
- `Candidate`
- `ElectionVoter` (composite primary key)
- `AdminAuditLog`

### Privacy Boundary
`ElectionVoter` associates an eligible identity with an election only. It contains no vote choice, ballot reference, or participation flag. Phase 5 voting structures must remain separate so identity and choice cannot be joined.

### Concurrency and Storage
Election rows are locked for candidate and eligibility mutations. Transition updates include stored-status/time predicates. Storage writes and deletes occur outside Prisma transactions.

## Phase 3 - Facial Recognition

**Status: Complete. Active liveness/PAD remains deferred.**

### Added
- Python 3.11 FastAPI face service using MediaPipe Tasks FaceLandmarker and FaceNet/facenet-pytorch.
- Browser-only local face-position guidance, manual capture fallback, and encrypted enrollment templates.
- Match-only face verification with quality checks and a short-lived, voter/purpose-bound, single-use challenge ID for replay protection.
- Duplicate-face detection, verification attempt logging, voter deletion, and admin reset.
- Service-key auth, loopback binding, in-memory frame processing, JWT/role protection, Zod validation, and degraded health reporting.

### Tables
- `FaceProfile`
- `FaceChallenge`
- `FaceAttempt`

### Privacy
Only explicitly captured frames are uploaded; browser-side positioning previews never leave the browser. No raw images or embeddings are persisted. Templates are AES-256-GCM encrypted with voter/model AAD binding. A passed verification is represented by an expiring FaceAttempt record. Face matching does not establish liveness: a photo displayed on a screen may pass. Active liveness is deferred.

### Phase 4 Handoff
Phase 4 consumes an unexpired passed FaceAttempt once when OTP is issued. Voter sign-in runs password, face match, OTP, risk check; a grant records authentication only and confers no voting authority.

### Phase 3 Handoff
Phase 3 is complete. Enrollment and verification use informed consent, server-side quality/matching, AES-256-GCM encrypted templates, and in-memory captured frames. The browser positioning detector is local-only and non-authoritative. No liveness is implemented; photo spoofing remains possible.

## Phase 4 - OTP and Risk-Based Authentication

**Status: Complete. Phase 5 implementation has not started.**

### Added
- Persisted OTP challenges bound to one consumed, unexpired face verification.
- HMAC-SHA256 OTP storage, SMTP/Mailpit delivery, resend cooldown/caps, attempt locking, and short-lived authentication grants.
- Deterministic risk engine, append-only security event stream, temporary account blocks, and admin unblock audit.
- Voter authentication wizard and admin security monitoring.
- MEDIUM step-up policy: recent face match (2 minutes), OTP TTL 3 minutes, 3 attempts per code, one resend, and 5-minute grant.

### Privacy Boundary
AuthGrant proves password, face, OTP, and risk completion. It contains no ballot or vote choice and must remain separate from all Phase 5 ballot structures.

### Phase 5 Handoff
Do not treat authentication as voting authorization. Phase 5 must implement a voting-authorization endpoint that, in one transaction, requires an unexpired, unused AuthGrant for the authenticated voter and atomically sets a new `AuthGrant.consumedAt`; add the field and uniqueness/locking protections before enabling vote issuance. In that transaction, confirm an `ElectionVoter` eligibility row for the requested election and call the existing `resolveElectionStatus` against the transaction's current time; allow voting only when effective status is `ACTIVE`. Keep authorization and ballot issuance idempotent under concurrency.

Add duplicate-vote activity as a new `SignalCollector` signal using only the Phase 5 participation/authorization event source; define its privacy-safe input and window in the Phase 5 risk spec. Do not query or associate ballot content to calculate risk. `AuthGrant` is an authentication record tied to a voter, OTP challenge, and face attempt. It must never have a relation, join key, or foreign key to a ballot, vote choice, anonymous voting token, or receipt.

Phase 5 depends on these Phase 3/4 decisions:
- Face verification is match-only; liveness is deferred and screen-displayed photos may pass. Server image-quality and matching checks remain authoritative; local browser positioning is guidance only.
- Face challenges are short-lived, voter- and purpose-bound, single-use replay-protection records; successful FaceAttempts expire and are consumed once when OTP is created.
- Authentication order is password, face match, OTP, then risk evaluation. OTP is keyed HMAC-SHA256 only, compared timing-safely, and never exposed through development routes or response fields.
- OTP attempts increment atomically before comparison. MEDIUM policy is face match within 2 minutes, OTP validity 3 minutes, 3 attempts per code, one resend, and a 5-minute grant. LOW policy is a 5-minute OTP, 5 attempts, up to 3 resends, and a 15-minute grant; both policies enforce a 60-second resend cooldown.
- AuthGrant is issued only after OTP success and a non-HIGH risk result. Existing grants are authentication evidence only; Phase 5 must add single-use consumption.
- Risk scores are server/admin-only; voter-facing responses, including assurance, must never expose scores. Every face and OTP strong-auth route is risk-gated; evaluation errors fail closed. HIGH blocks use one active block, doubling escalation capped at 24 hours, and one alert attempt per block.
- Password login keeps generic responses and the same cost-12 password-comparison path for existing and non-existing voter accounts.
- `ElectionVoter` is identity eligibility only. Use `resolveElectionStatus` for effective election lifecycle and keep voter identity/eligibility structurally separate from ballots and anonymous tokens.
- Security events retain hashed IPs only; administrative unblock requires a note and audit record.

## Phase 5 - Anonymous Voting

### Added
- Per-election blind-signing and ballot-encryption RSA key pairs generated at publish and deleted at unpublish.
- AES-256-GCM sealed private keys with purpose/election AAD, public signing/encryption fingerprints, and custody guards.
- Blind-RSA authorization that consumes one AuthGrant, requires eligibility/ACTIVE status, and stores one credential issuance per voter/election.
- Anonymous RSA-OAEP ciphertext ballots with SHA-256 ciphertext references and election-specific nullifiers.
- CLOSED-only aggregate tally, idempotent recomputation, audited tally, admin voting counts/fingerprints, and voter ballot-info UI.
- Browser wizard, local credential resume storage, random anonymity delay, and credentials-omitted cast request.

### Privacy Boundary
`ElectionParticipation` knows that a voter received a credential. `Ballot` knows only election, ciphertext, ciphertext hash, nullifier, key version, and coarse cast hour. It has no voter or grant relation. The cast route is outside authentication and request logging stacks and emits only anonymous invalid/duplicate events.

### Remaining Limitations
The browser, network, server operator, master-key holder, database administrator, and full infrastructure are still trusted in this academic demonstration. IP/timing correlation, physical row order, malware, lost credentials, coercion resistance, and end-to-end verifiability remain limitations. A future threshold/HSM custody design can reduce master-key trust; Phase 6 anchors full ciphertext bytes in event data and ballot-set hashes without adding voter links.

### Phase 6 Handoff
- Only anchor after close; emit each full 384-byte ciphertext, its SHA-256 hash and nullifier in `BallotRecorded` event data. Do not store ciphertext in contract state.
- Submit ballots in deterministic shuffled batches so retries reproduce the same order and block timestamps do not correlate with individual cast timing.
- Contract storage is limited to closure/count state, nullifier-used flags, counters and hashes. Do not add voter, grant, participation, choice or IP fields.
- Hardhat events map to anonymous Ballot rows without any voter link. Integrity verification compares event ciphertext bytes as well as hashes, nullifiers, indexes and linked chain heads against PostgreSQL.

## Phase 6 - Step 0 Acceptance and Step 1 Hardhat Toolchain Spike

### Step 0 Manual End-to-End Acceptance

**Status: Complete.** User-reported results on 2026-12-08: all eight manual checks passed.

1. Voter registration and face enrollment: PASS.
2. `npm run e2e:prepare`: PASS.
3. Election A face verification, OTP, vote, and ballot reference: PASS.
4. Repeat vote in Election A rejected (no Vote button): PASS.
5. Refresh during Election B anonymous submission resumed and finished: PASS.
6. Expired Election C grant required fresh verification: PASS.
7. Election D submission after admin closed the election was rejected with a clear message: PASS.
8. Close Election A and tally: PASS; tally showed one vote.

`server/.env` explicitly sets `LOW_RISK_GRANT_TTL_MINUTES=15`. The API was restarted after this setting was restored and health checks confirmed the database, face service, and mail service were ready.

### Step 1 Hardhat Toolchain and Phase 6 Implementation

**Status: Implemented and validated locally.** The approved correction is reflected in the contract: `BallotRecorded` carries the complete 384-byte RSA-OAEP ciphertext in event data; contract storage does not contain ciphertext.

Pinned toolchain: Hardhat `3.24.0`, Solidity `0.8.39` (EVM target `osaka`), ethers `6.17.0`, OpenZeppelin Contracts `5.6.1`. Hardhat 3 was selected for the project's ESM/Node 24 toolchain, Node's built-in test runner, and Windows-compatible HTTP JSON-RPC workflow; rationale and the dev-only Zod audit finding are recorded in `blockchain/README.md`.

The actual contract was compiled, deployed, and called through a separately started Hardhat node at `http://127.0.0.1:8545` (chain ID `31337`). The JSON-RPC integration test passed: `1` passed, `0` failed, `0` skipped. It verified complete event ciphertexts, sequential indexes, nullifier uniqueness, tally anchoring, linked chain heads, block hash/parent hash/timestamp, and the 50-ballot limit. A 50-ballot batch used `2,121,842` gas against a local `60,000,000` block limit (about `3.54%`).

| `recordBallots` batch | Measured gas |
|---:|---:|
| 1 ballot | 115,577 |
| 10 ballots | 484,041 |
| 25 ballots | 1,098,125 |
| 50 ballots | 2,121,842 |

`MAX_BATCH_SIZE` and `ANCHOR_MAX_BATCH_SIZE` remain `50`. Gas values are local Hardhat EDR measurements, not public-chain estimates. The deterministic shuffled order supports safe restart after partial batch/RPC failures; the server verifies the database ballot set against all event fields and payload bytes before tallying, then anchors and verifies the tally hash.

Added the authenticated admin blockchain integrity endpoint and Election Detail view. It shows check results plus linked ballot hashes, chain heads, transaction and block metadata; it never sends ciphertext to the browser. `npm run dev:all` starts the local node, and `npm run deploy:local` deploys the ledger over JSON-RPC. Server anchoring remains opt-in: configure the local contract address and Hardhat development key in `server/.env`, enable `BLOCKCHAIN_ENABLED`, then restart the API.

Validation: `npm test` passed with server `103/103` and client `50/50` tests; no skips. `npm run build` and `npm run lint` passed. The face-service suite was not part of this Phase 6 change.
