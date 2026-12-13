# Secure E-Voting System

A secure and privacy-aware electronic voting platform combining facial recognition, blockchain verification, and anonymous voting tokens to deliver elections you can trust.

> **Phases 1–6** are implemented. Phase 6's local blockchain anchoring remains opt-in and requires a local ledger deployment; see [Local Blockchain](#local-blockchain).

---

## Table of Contents

- [Features (Phase 1)](#features-phase-1)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Quick Start](#quick-start)
- [Environment Variables](#environment-variables)
- [Database Setup](#database-setup)
- [Running the Application](#running-the-application)
- [Testing](#testing)
- [API Endpoints](#api-endpoints)
- [Security Implementation](#security-implementation)
- [Roadmap](#roadmap)

---

## Features (Phase 1)

- **Voter Registration** — Create accounts with Voter ID, email, and strong password
- **Dual Login** — Separate voter (email or Voter ID) and admin login flows
- **Session Management** — Secure httpOnly cookie-based JWT authentication
- **Role-Based Access Control** — Voter and Admin roles with database re-verification
- **Admin Dashboard** — Real-time voter statistics (total, active, suspended)
- **Voter Dashboard** — Profile information and security status overview
- **Input Validation** — Matching Zod schemas on both client and server
- **Rate Limiting** — Configurable per-endpoint rate limits
- **CSRF Protection** — Origin header validation on state-changing requests
- **Error Handling** — Consistent JSON error responses with no information leakage

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS v3 |
| **Backend** | Express, TypeScript, Prisma ORM |
| **Database** | PostgreSQL 16 |
| **Blockchain** | Solidity 0.8.39, Hardhat 3.24.0, ethers 6.17.0 |
| **Auth** | JWT (httpOnly cookies), bcryptjs (cost 12) |
| **Validation** | Zod (shared schemas) |
| **Logging** | Pino + pino-pretty |
| **Testing** | Vitest, Supertest, React Testing Library |

---

## Project Structure

```
secure-evoting/
├── package.json              # Root orchestration scripts
├── docker-compose.yml        # PostgreSQL container
├── .gitignore
├── blockchain/               # Hardhat contract, JSON-RPC tests, local deploy/demo scripts
│
├── server/                   # Express API
│   ├── prisma/
│   │   ├── schema.prisma     # Voter + AdminUser models
│   │   └── seed.ts           # Idempotent admin seeder
│   ├── src/
│   │   ├── config/           # env, database, logger
│   │   ├── middleware/        # auth, csrf, rate-limit, error, 404
│   │   ├── validators/       # Zod input schemas
│   │   ├── services/         # Business logic
│   │   ├── controllers/      # Request/response handling
│   │   ├── routes/           # Express routers
│   │   ├── utils/            # Errors, asyncHandler, response
│   │   ├── __tests__/        # API integration tests
│   │   ├── app.ts            # Express app configuration
│   │   └── server.ts         # HTTP server + graceful shutdown
│   └── configs               # tsconfig, eslint, vitest, prettier
│
└── client/                   # React SPA
    ├── src/
    │   ├── components/ui/    # 10 reusable components
    │   ├── context/          # AuthContext (session management)
    │   ├── hooks/            # Custom React hooks
    │   ├── layouts/          # Public, Voter, Admin layouts
    │   ├── lib/              # Shared validation logic
    │   ├── pages/            # Route page components
    │   ├── routes/           # Router + ProtectedRoute
    │   ├── services/         # Axios API client
    │   └── __tests__/        # Component + validation tests
    └── configs               # vite, tailwind, tsconfig, etc.
```

---

## Prerequisites

- **Node.js** ≥ 18.x for the web app; ≥ 22 for the blockchain package
- **npm** ≥ 9.x
- **PostgreSQL** 16.x — via Docker (recommended) or local installation

---

## Quick Start

```bash
# 1. Clone and install
git clone <repository-url>
cd secure-evoting
npm install
cd server && npm install && cd ..
cd client && npm install && cd ..
cd blockchain && npm install && cd ..

# 2. Environment
cp server/.env.example server/.env
# Edit server/.env with your database credentials and a strong JWT_SECRET

# 3. Database (Docker)
docker-compose up -d

# 4. Migrate and seed
npm run db:migrate
npm run db:seed

# 5. Run
npm run dev
```

The server runs on `http://localhost:5000` and the client on `http://localhost:5173`.

---

## Environment Variables

### Server (`server/.env`)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | ✅ | — | PostgreSQL connection string |
| `JWT_SECRET` | ✅ | — | Min 32 characters |
| `JWT_EXPIRES_IN` | | `24h` | Token expiry duration |
| `PORT` | | `5000` | Server port |
| `NODE_ENV` | | `development` | `development` / `production` / `test` |
| `CLIENT_URL` | ✅ | — | Frontend URL for CORS |
| `COOKIE_DOMAIN` | | `localhost` | Cookie domain |
| `STORAGE_DIR` | | `uploads` | Local candidate-photo storage directory |
| `DEMO_PASSWORD` | | generated | Optional password for demo seed voter accounts |
| `RATE_LIMIT_WINDOW_MS` | | `900000` | Rate limit window (15 min) |
| `RATE_LIMIT_GLOBAL_MAX` | | `500` | Global max requests per window |
| `RATE_LIMIT_AUTH_MAX` | | `20` | Auth endpoint max per window |

### Seed only (not required for server boot)

| Variable | Description |
|----------|-------------|
| `ADMIN_EMAIL` | Admin account email |
| `ADMIN_PASSWORD` | Admin account password (min 8 chars) |
| `ADMIN_FULL_NAME` | Admin display name |

---

## Database Setup

### Option A: Docker (Recommended)

```bash
docker-compose up -d          # Start PostgreSQL container
npm run db:migrate             # Run Prisma migrations
npm run db:seed                # Seed admin user
npm run db:studio              # Open Prisma Studio (optional)
```

### Option B: Local PostgreSQL

1. Install PostgreSQL 16
2. Create database and user:

```sql
CREATE USER evoting_user WITH PASSWORD 'evoting_secure_pass_2024';
CREATE DATABASE evoting_db OWNER evoting_user;
```

3. Update `server/.env` with your connection string
4. Run migrations and seed as above

---

## Running the Application

```bash
# Both server and client concurrently
npm run dev

# Server, client, face service, and local Hardhat node
npm run dev:all

# Server only
npm run dev:server

# Client only
npm run dev:client
```

### Local Blockchain

The local API ledger is opt-in. Start the Hardhat node with `npm run dev:blockchain`, then run `npm run chain:deploy` from the repository root. Deployment identity is recorded in PostgreSQL; the ACTIVE `ChainDeployment` row is authoritative. Configure `BLOCKCHAIN_ENABLED=true`, `CHAIN_RPC_URL=http://127.0.0.1:8545`, `CHAIN_ID=31337`, `RELAYER_PRIVATE_KEY`, and `ANCHOR_MAX_BATCH_SIZE=50`. `CHAIN_CONTRACT_ADDRESS` is a first-run bootstrap only when no ACTIVE deployment exists. After `npm run chain:resync`, the running API reloads the new address from the database without an environment edit or restart. Resync and deploy refuse the verified `evoting_db`; use a separate disposable database and election for restart demos. Keep the development private key confined to the local Hardhat chain.

### Production Build

```bash
npm run build              # Build both
npm run build:server       # Server only (tsc → dist/)
npm run build:client       # Client only (vite build → dist/)
```

---

## Testing

```bash
# All tests
npm test

# Server tests only (requires PostgreSQL)
npm run test:server

# Client tests only
npm run test:client

# Blockchain JSON-RPC integration test (requires the local Hardhat node)
npm run test:blockchain

# Type checking
cd server && npm run typecheck
cd client && npm run typecheck
```

### Server Test Requirements

Server tests need a running PostgreSQL instance. Create a test database:

```sql
CREATE DATABASE evoting_test_db OWNER evoting_user;
```

The test setup (`server/src/__tests__/setup.ts`) automatically configures the test `DATABASE_URL` and truncates tables between tests.

---

## API Endpoints

### Authentication

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `POST` | `/api/auth/voter/register` | — | Register new voter |
| `POST` | `/api/auth/voter/login` | — | Voter login (email or Voter ID) |
| `POST` | `/api/auth/admin/login` | — | Admin login |
| `POST` | `/api/auth/logout` | ✅ | Clear auth cookie |
| `GET` | `/api/auth/me` | ✅ | Get current user |

### Voter

| Method | Endpoint | Auth | Role | Description |
|--------|----------|------|------|-------------|
| `GET` | `/api/voter/dashboard-summary` | ✅ | VOTER | Get voter profile |

### Admin

| Method | Endpoint | Auth | Role | Description |
|--------|----------|------|------|-------------|
| `GET` | `/api/admin/dashboard-summary` | ✅ | ADMIN | Get voter statistics |

### System

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Health check with DB status |

---

## Security Implementation

| Measure | Detail |
|---------|--------|
| Password Hashing | bcryptjs, cost factor 12 |
| Timing-Safe Login | Precomputed dummy hash compared when user doesn't exist |
| No User Enumeration | Same error for wrong password and non-existent user |
| Cookie Security | `httpOnly`, `sameSite: lax`, `secure` in production |
| CSRF Protection | Origin/Referer header validation on state-changing requests |
| RBAC | Database re-check on every protected request |
| Rate Limiting | Configurable per-endpoint, `trust proxy` enabled |
| Input Validation | Zod schemas on both client and server |
| Duplicate Prevention | Prisma P2002 catch (no check-then-insert) |
| Logging | Pino with password/cookie/auth header redaction |
| Security Headers | Helmet middleware |
| Body Limit | 10KB max JSON body |
| Graceful Shutdown | SIGINT/SIGTERM handlers with 10s forced exit |

---

## Phase 2 API Overview

### Admin Elections

- `GET /api/admin/elections`
- `POST /api/admin/elections`
- `GET /api/admin/elections/:id`
- `PATCH /api/admin/elections/:id`
- `DELETE /api/admin/elections/:id`
- `POST /api/admin/elections/:id/publish`
- `POST /api/admin/elections/:id/unpublish`
- `POST /api/admin/elections/:id/open-now`
- `POST /api/admin/elections/:id/close`
- `GET /api/admin/elections/:id/blockchain` — linked ballot block metadata and integrity checks

### Admin Candidates and Eligibility

- `GET/POST /api/admin/elections/:id/candidates`
- `PATCH/DELETE /api/admin/elections/:id/candidates/:candidateId`
- `PUT /api/admin/elections/:id/candidates/order`
- `PUT/DELETE /api/admin/elections/:id/candidates/:candidateId/photo`
- `GET/POST /api/admin/elections/:id/eligible-voters`
- `POST /api/admin/elections/:id/eligible-voters/add-all-active`
- `DELETE /api/admin/elections/:id/eligible-voters/:voterId`

### Voters, Photos, and Audit

- `GET /api/voter/elections`
- `GET /api/voter/elections/:id`
- `GET /api/candidates/:candidateId/photo`
- `GET /api/admin/voters`
- `PATCH /api/admin/voters/:id/status`
- `GET /api/admin/audit-logs`

All responses use `{ success: true, data }` or `{ success: false, error: { code, message, details? } }`.

## Election Lifecycle

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PUBLISHED: publish
    PUBLISHED --> DRAFT: unpublish while SCHEDULED
    PUBLISHED --> PUBLISHED: open-now while SCHEDULED
    PUBLISHED --> CLOSED: close while SCHEDULED or ACTIVE
    DRAFT --> [*]: delete

    PUBLISHED --> SCHEDULED: now < startTime
    PUBLISHED --> ACTIVE: startTime <= now < endTime
    PUBLISHED --> CLOSED: now >= endTime
    CLOSED --> CLOSED: stored closure is irreversible
```

Effective status is derived in UTC on every read and transition. SQL predicates implement the same boundaries for pagination and dashboard counts; no cron or background status job is used.

Candidate and eligibility mutations lock the election row inside the transaction. Publish and time-sensitive transitions use conditional updates, while file writes happen outside database transactions and are removed on rollback or replaced after commit.

Candidate photos are authenticated, key-based local disk files. Uploads are limited to 2 MB and verified through JPEG, PNG, or WebP magic bytes. The database stores an opaque UUID key, never a public URL or user filename. Eligibility remains separate from all voting-choice structures so the later Phase 5 architecture cannot join identity to candidate choice.

## Demo Seed

```bash
npm run db:seed
DEMO_PASSWORD='ChooseAStrongDemoPassword' npm run db:seed:demo
```

The demo seed refuses to run in production and requires the existing seeded admin. It is idempotent and creates clearly labeled DRAFT/SCHEDULED elections plus demo voters.

---

## Phase 3 Face Service

The Python face service runs on `127.0.0.1:8001` and requires `X-Service-Key`. The browser sends camera frames only to the Node API, never directly to Python.

```mermaid
flowchart LR
    Browser -->|captured frames only| Node[Node Express]
    Browser -->|local face positioning| MediaPipe[MediaPipe Tasks Vision]
    Node -->|loopback service key| Python[Python FastAPI]
    Python -->|server-authoritative quality, match, embeddings| Node
    Node -->|AES-256-GCM templates| PostgreSQL
```

Face APIs:

- `GET /api/face/status`
- `POST /api/face/challenge`
- `POST /api/face/register`
- `POST /api/face/verify`
- `DELETE /api/face/profile`
- `GET /api/admin/face/attempts`
- `DELETE /api/admin/voters/:id/face-profile`

The browser uses `@mediapipe/tasks-vision` **1.3.0** (Apache-2.0) for local-only face positioning. Its shipped JavaScript module is about 156 KB; the WASM runtime is about 14.94 MB per variant, and the FaceLandmarker model is about 3.76 MB. WASM, model, license, and notice assets are served from this application; no third-party CDN is used. The detector only guides framing. Only explicitly captured enrollment/verification frames are uploaded. Node and the Python service perform the authoritative image-quality checks, face matching, and embedding work.

Face verification and enrollment are match-only: there is no active liveness or movement challenge. **A photo of a face shown on a screen may pass.** This is not certified presentation-attack protection. Liveness detection is deferred future work.

Templates are encrypted with AES-256-GCM and voter/model AAD. Raw frames and embeddings are never persisted or logged. The default match threshold is provisional until calibration with local webcam data.

Start all local services:

```powershell
npm run dev:all
```

Camera access requires HTTPS or `localhost`. If the face service is unavailable, Node returns `503 FACE_SERVICE_UNAVAILABLE` and `/api/health` reports degraded face status.

---

## Roadmap

| Phase | Feature | Status |
|-------|---------|--------|
| 1 | Foundation & Authentication | ✅ Complete |
| 2 | Election Management | ✅ Complete |
| 3 | Facial Recognition | ✅ Complete |
| 4 | OTP & Risk-Based Auth | ✅ Complete |
| 5 | Voting & Anonymous Tokens | ✅ Complete |
| 6 | Blockchain Integration | ✅ Complete (local opt-in) |
| 7 | Receipts, Results and Analytics | 🔲 Planned |
| 8 | Dialogflow Assistant | 🔲 Planned |
| 9 | Full QA, Deployment & Demo | 🔲 Planned |

---

## Phase 4 Authentication Flow

```mermaid
sequenceDiagram
    participant V as Voter
    participant C as Client
    participant A as API
    participant F as Face Service
    participant M as Mailpit/SMTP
    V->>C: Login with password
    C->>A: Password session
    C->>A: Start face challenge
    A->>F: Match face to enrolled template
    F-->>A: PASSED verification
    C->>A: Send OTP
    A->>M: SMTP delivery
    M-->>V: 6-digit code
    C->>A: Verify OTP
    A-->>C: Short-lived AuthGrant
```

Password login is unchanged; a short-lived, voter- and purpose-bound single-use challenge ID prevents face-request replay, and a passed face verification is consumed once when creating its OTP challenge. OTP verification creates a database-backed grant only after the risk check passes. The JWT payload remains `sub` and `role` only.

### Risk policy

| Signal | Window | Contribution |
|---|---|---|
| Failed face verification: 1 / 2 / 3+ | 15 minutes | +5 / +15 / +25 |
| Failed OTP: 1 / 2 / 3+ | 15 minutes | +5 / +15 / +25 |
| OTP lock | 15 minutes | bounded extra points |
| Strong-auth request burst above 8 | 5 minutes | +20 |
| Login from an unseen network | all retained prior successful logins | +5 |
| 3+ login networks | 1 hour | +15 |
| Credential stuffing from one network | 15 minutes | +30 |
| Duplicate-face attempt | 24 hours | +30 |
| Prior account blocks | 24 hours | +15 |

Scores are 0-29 LOW/ALLOW, 30-59 MEDIUM/STEP_UP, and 60+ HIGH/BLOCK. The engine is deterministic and explainable; it is not machine learning.
HIGH blocks are serialized to keep one active block per voter. Consecutive blocks double from 15 minutes and cap at 24 hours; one security-alert email is attempted when each block is created. Risk scores and signal contributions are visible only to administrators, never voters.

MEDIUM step-up requires a face match completed within the last 2 minutes, an OTP valid for 3 minutes, 3 attempts per code, at most 1 resend, and a 5-minute grant. LOW OTP challenges last 5 minutes, allow 5 attempts and 3 resends, and grant 15-minute grants. Resends have a 60-second cooldown.

### Mailpit

Docker: `docker compose up -d mailpit postgres`, configure `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`, `SMTP_SECURE=false`, and open `http://localhost:8025`.

Without Docker, run the Mailpit Windows binary locally with SMTP on port 1025 and the web UI on port 8025. It is not a production mail provider.

### Privacy and operations

Network identities are HMAC-SHA256 hashes; OTP codes are HMAC-SHA256 keyed hashes. OTP and security events never store plaintext codes or raw IP addresses. Prune old security events manually with `npm run db:prune:security`; no cron is installed.

`TRUST_PROXY`, `OTP_HMAC_SECRET`, `RISK_IP_HMAC_SECRET`, `SMTP_*`, `MAIL_FROM`, and `SECURITY_EVENT_RETENTION_DAYS` are required or validated in environment configuration.

## Phase 5 Anonymous Voting

```mermaid
sequenceDiagram
    participant B as Voter Browser
    participant A as Authorization API
    participant C as Anonymous Cast API
    participant DB as PostgreSQL
    B->>B: Generate 32-byte token
    B->>B: Blind token with election signing public key
    B->>A: Session + electionId + blinded message
    A->>A: Check eligibility, status, grant, and risk
    A->>A: Blind-sign and consume grant once
    A-->>B: Blind signature
    B->>B: Unblind and verify signature
    B->>C: Anonymous token, signature, candidate (no cookie)
    C->>C: Verify signature and encrypt choice
    C->>DB: Store ciphertext, hash, nullifier, cast hour
```

A plain random server-issued token would be linkable because issuance records the voter. Phase 5 instead blinds a browser-generated token. Authorization signs the blinded message and never receives the final token. The ballot route verifies the final signature, RSA-OAEP encrypts the choice, and stores only an election ID, ciphertext, ciphertext hash, nullifier, key version, and coarse cast hour.

The signing suite is `RSABSSA-SHA384-PSS-Deterministic` from pinned `@cloudflare/blindrsa-ts` 0.4.6 (Apache-2.0). Election signing and ballot encryption use separate 3072-bit RSA keys by default. Private keys are AES-256-GCM sealed with a 32-byte master key and purpose/election AAD. Signing custody requires an ACTIVE election; encryption-key custody requires CLOSED.

### Honest anonymity limits

- A trusted election authority holding the master key can decrypt ballots or bypass custody defenses.
- Network IP/timing correlation, browser malware, PostgreSQL physical row order, and browser refresh/history timing can weaken anonymity.
- Ballots have no voter, grant, participation, or security-event relation. Browser storage tradeoffs and lost-credential behavior are explained in the voting UI.
- No coercion resistance, vote-buying resistance, end-to-end verifiability, or certified election guarantees are claimed.
- This remains an academic demonstration, not a certified election system.

### Presentation explanation

The browser creates a secret token and blinds it before authorization. The election authority signs without seeing the token, then the browser unblinds and verifies it. A separate anonymous route receives only the token, signature, election, and candidate. It stores encrypted ballots and cannot join them back to voter identity.

### Phase 5 environment

- `ELECTION_KEY_ENCRYPTION_KEY`: base64 encoding of exactly 32 bytes.
- `ELECTION_SIGNING_KEY_BITS`: RSA signing modulus, default 3072 and minimum 2048.
- `VOTE_CAST_RATE_LIMIT_WINDOW_MS` / `VOTE_CAST_RATE_LIMIT_MAX`: anonymous cast rate limits.
- `VITE_ANONYMITY_DELAY_MIN_MS` / `VITE_ANONYMITY_DELAY_MAX_MS`: random client delay before anonymous cast.

## Scripts Reference

| Script | Description |
|--------|-------------|
| `npm run dev` | Start both server and client |
| `npm run build` | Build both for production |
| `npm test` | Run all tests |
| `npm run lint` | Lint all code |
| `npm run format` | Format all code |
| `npm run db:migrate` | Run Prisma migrations |
| `npm run db:seed` | Seed admin user |
| `npm run db:studio` | Open Prisma Studio |
| `npm run db:generate` | Regenerate Prisma client |
| `npm run db:seed:demo` | Create demo-only elections and voters |
| `npm run db:prune:security` | Delete security events older than the retention setting |
| `npm run dev:face` | Start the Python face service |
| `npm run dev:all` | Start Node, Python face service, React, and the local Hardhat RPC node |
| `npm run elections:backfill-keys` | Idempotently generate keys for PUBLISHED elections missing them |
| `npm run simulate:election -- --voters 50` | Run a non-production election simulation |

---

## License

Academic Demonstration Project — Secure E-Voting System.
