# Secure E-Voting System

## Quick start (Windows, no Docker)

This walkthrough uses a separate local database named `evoting_demo_db`. Do not point it at
the verified `evoting_db`. The root `npm run dev:all` script starts the API, client, face
service, and local Hardhat node together; after they are running, deploy the ledger from a
second terminal. The running API reads the new ACTIVE deployment from PostgreSQL.

### Prerequisites

- Git, Node.js 22 or newer, and npm
- PostgreSQL 16 running locally
- Python 3.11
- The Windows x64 Mailpit binary from [Mailpit Releases](https://github.com/axllent/mailpit/releases/latest)
- A webcam for face enrollment and verification

### Clone and install

In PowerShell, replace `OWNER/REPOSITORY` with this project's GitHub location:

```powershell
git clone https://github.com/OWNER/REPOSITORY.git secure-evoting
Set-Location secure-evoting
npm ci
Push-Location server; npm ci; Pop-Location
Push-Location client; npm ci; Pop-Location
Push-Location blockchain; npm ci; Pop-Location

py -3.11 -m venv face-service\.venv
.\face-service\.venv\Scripts\python.exe -m pip install --upgrade pip setuptools wheel
.\face-service\.venv\Scripts\python.exe -m pip install numpy==1.26.4 pillow==10.2.0 torch==2.2.2 torchvision==0.17.2
.\face-service\.venv\Scripts\python.exe -m pip install --no-deps facenet-pytorch==2.6.0
.\face-service\.venv\Scripts\python.exe -m pip install requests==2.32.3 tqdm==4.67.1
.\face-service\.venv\Scripts\python.exe -m pip install mediapipe==0.10.21 fastapi==0.115.8 uvicorn==0.34.0 python-multipart==0.0.20 pytest==8.3.5 ruff==0.9.7 mypy==1.15.0

.\face-service\.venv\Scripts\python.exe face-service\scripts\download_models.py --output face-service\models\face_landmarker.task
.\face-service\.venv\Scripts\python.exe face-service\scripts\download_models.py --output client\public\models\face_landmarker.task
```

The model download script checks the expected SHA-256. These model files are local,
git-ignored assets; do not add them to a commit.

### Create a disposable PostgreSQL database

Start the PostgreSQL Windows service, then open SQL Shell (`psql`) as a PostgreSQL
administrator and run:

```sql
CREATE ROLE evoting_user LOGIN PASSWORD 'evoting_local_only';
CREATE DATABASE evoting_demo_db OWNER evoting_user;
```

If `evoting_user` already exists, choose a different local role name in both SQL statements
and in `server\.env`. The database URL must use the same role and password. Do not
substitute `evoting_db`.

### Configure the environment files

Create ignored local files from the examples:

```powershell
Copy-Item server\.env.example server\.env
Copy-Item client\.env.example client\.env
Copy-Item face-service\.env.example face-service\.env
```

Edit `server\.env` for this demo:

```dotenv
DATABASE_URL=postgresql://evoting_user:evoting_local_only@127.0.0.1:5432/evoting_demo_db?schema=public
CLIENT_URL=http://localhost:5173
NODE_ENV=development
BLOCKCHAIN_ENABLED=true
CHAIN_RPC_URL=http://127.0.0.1:8545
CHAIN_ID=31337
ANCHOR_MAX_BATCH_SIZE=50
SMTP_HOST=127.0.0.1
SMTP_PORT=1025
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
```

Keep the other non-secret local defaults in the example. Replace `JWT_SECRET` with a
generated value and generate separate values for `FACE_DATA_ENCRYPTION_KEY`,
`ELECTION_KEY_ENCRYPTION_KEY`, `OTP_HMAC_SECRET`, and `RISK_IP_HMAC_SECRET`. Run this
command once per value and paste each output into its corresponding line:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

The four encryption/HMAC keys require 32 random bytes; base64 output is the expected format.
The same command gives a sufficiently long random `JWT_SECRET`. For this local-only
`dev:all` script, `FACE_SERVICE_KEY` must match the development value set by `dev:face`
(`development-service-key-at-least-32-characters`). It is a public local development
setting, not a production credential. The face service does not load its `.env` file when
started by `dev:all`; that npm script supplies the model path, service key, and development
mode itself.

Set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `ADMIN_FULL_NAME` in `server\.env` to the local
administrator credentials you want. Choose a unique demo password; the example value is
only a placeholder. Set `RELAYER_PRIVATE_KEY` after starting the local Hardhat node: copy
Account #0's development key from the node's startup output. This deterministic key is
public and must only be used with this local chain. Do not use any real wallet key.

The client example's `VITE_ANONYMITY_DELAY_MIN_MS` and
`VITE_ANONYMITY_DELAY_MAX_MS` are local presentation delays, not secrets. Keep the assistant
at `ASSISTANT_PROVIDER=local-faq`; Dialogflow credentials are not needed for this demo.

### Start Mailpit, migrate, seed, and run

Extract the Mailpit Windows x64 release somewhere outside the repository. In its own
PowerShell window, run `.\mailpit.exe --listen 127.0.0.1:8025 --smtp 127.0.0.1:1025`.
This binds the SMTP and web UI listeners to loopback; open `http://localhost:8025` to see
OTP emails.

Run the migrations and seed the admin using the root scripts (which use the configured
`server\.env`):

```powershell
npm run db:migrate:deploy
npm run db:seed
```

If you still need to obtain the local Hardhat development key, start `npm run dev:blockchain`
once, copy Account #0's displayed key into `RELAYER_PRIVATE_KEY`, then stop that node with
Ctrl+C. Start all four development services with the existing one-command script:

```powershell
npm run dev:all
```

After the Hardhat node reports that it is listening on port 8545, open a second terminal in
the repository and deploy/register the contract:

```powershell
npm run chain:deploy
```

The API may be running before the contract is deployed; it reloads the ACTIVE deployment
from the database after this command, so no `.env` address edit or API restart is needed.
`npm run dev:all` starts its own node: do not start a separate node on port 8545 at the same
time. The expected local URLs are the client at `http://localhost:5173`, API at
`http://localhost:5000`, face service at `http://127.0.0.1:8001`, and Mailpit at
`http://localhost:8025`.

For the strict **node → deploy → app** order, use separate PowerShell terminals instead:
start `npm run dev:blockchain` and leave it running, run `npm run chain:deploy` in another
terminal, then start `npm run dev` and `npm run dev:face` in their own terminals. Do not run
`npm run dev:all` in this mode because it starts a second Hardhat node. The one-command
alternative is `npm run dev:all` first, followed by `npm run chain:deploy` once its node is
ready; the API reloads the recorded deployment.

Before presenting, use the seeded admin to create a DRAFT election with at least two
candidates. During the demo, add the newly registered voter with **Add all active**, publish
the election, and select **Open now**. For the click-by-click run sheet, see
[docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).

A secure and privacy-aware electronic voting platform combining facial recognition, blockchain verification, and anonymous voting tokens to deliver elections you can trust.

> **Phases 1–8** are implemented. Blockchain anchoring remains opt-in and requires a local ledger deployment; see [Local Blockchain](#local-blockchain). Phase 9 (deployment) is planned.

---

## Table of Contents

- [Features (Phase 1)](#features-phase-1)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Quick start (Windows, no Docker)](#quick-start-windows-no-docker)
- [Demo script](docs/DEMO_SCRIPT.md)
- [Environment Variables](#environment-variables)
- [Database Setup](#database-setup)
- [Running the Application](#running-the-application)
- [Testing](#testing)
- [API Endpoints](#api-endpoints)
- [Security Implementation](#security-implementation)
- [Help Assistant (Phase 8)](#help-assistant-phase-8)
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

- Git, Node.js 22 or newer, npm, PostgreSQL 16, Python 3.11, and a webcam.
- For the no-Docker Windows setup, use the [Quick start at the top](#quick-start-windows-no-docker).

---

## Quick Start

Follow the complete no-Docker Windows sequence at the top of this README. It uses
`npm run db:migrate:deploy`, `npm run db:seed`, `npm run dev:all`, and
`npm run chain:deploy`.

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
| `ASSISTANT_PROVIDER` | | `local-faq` | `local-faq` (default) or `dialogflow` |
| `ASSISTANT_RATE_LIMIT_WINDOW_MS` | | `60000` | Public assistant rate-limit window |
| `ASSISTANT_RATE_LIMIT_MAX` | | `10` | Assistant requests per IP per window |
| `DIALOGFLOW_PROJECT_ID` | Dialogflow only | — | Google Cloud project ID |
| `DIALOGFLOW_CLIENT_EMAIL` | Dialogflow only | — | Service-account email; server-side only |
| `DIALOGFLOW_PRIVATE_KEY` | Dialogflow only | — | Service-account private key; server-side only |
| `DIALOGFLOW_LANGUAGE_CODE` | | `en` | Dialogflow ES language code |

### Seed only (not required for server boot)

| Variable | Description |
|----------|-------------|
| `ADMIN_EMAIL` | Admin account email |
| `ADMIN_PASSWORD` | Admin account password (min 8 chars) |
| `ADMIN_FULL_NAME` | Admin display name |

### Complete local-demo environment checklist

The examples are [server/.env.example](server/.env.example),
[client/.env.example](client/.env.example), and
[face-service/.env.example](face-service/.env.example). They contain placeholders and
local-development values, not production credentials. For the demo, set these server
variables: `DATABASE_URL`, `JWT_SECRET`, `CLIENT_URL`, `FACE_SERVICE_KEY`,
`FACE_DATA_ENCRYPTION_KEY`, `OTP_HMAC_SECRET`, `RISK_IP_HMAC_SECRET`,
`ELECTION_KEY_ENCRYPTION_KEY`, `BLOCKCHAIN_ENABLED`, `CHAIN_RPC_URL`, `CHAIN_ID`,
`RELAYER_PRIVATE_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `ADMIN_FULL_NAME`.

The mail variables for local Mailpit are `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`,
`SMTP_USER`, and `SMTP_PASS`. Set them to `127.0.0.1`, `1025`, `false`, blank, and blank
respectively. The Quick Start gives the database URL, chain values, and instructions to
generate the cryptographic values. For all other settings, keep the local defaults in
`server/.env.example`:

| Group | Variables and local defaults |
|---|---|
| Server/session | `JWT_EXPIRES_IN=24h`, `PORT=5000`, `NODE_ENV=development`, `COOKIE_DOMAIN=localhost` |
| Request limits | `RATE_LIMIT_WINDOW_MS=900000`, `RATE_LIMIT_GLOBAL_MAX=500`, `RATE_LIMIT_AUTH_MAX=20` |
| Storage | `STORAGE_DIR=uploads` |
| Face service | `FACE_SERVICE_URL=http://127.0.0.1:8001`, `FACE_SERVICE_TIMEOUT_MS=30000`, `FACE_MATCH_THRESHOLD=0.82`, `FACE_DUPLICATE_THRESHOLD=0.92`, `FACE_CHALLENGE_TTL_SECONDS=180`, `FACE_VERIFICATION_TTL_MINUTES=10`, `FACE_ENROLL_MIN_USABLE_FRAMES=5`, `FACE_VERIFY_MIN_USABLE_FRAMES=3` |
| OTP and risk | `LOW_RISK_GRANT_TTL_MINUTES=15`, `SECURITY_EVENT_RETENTION_DAYS=90`, `TRUST_PROXY=loopback` |
| Mail | `MAIL_FROM=Secure E-Voting <no-reply@secure-vote.local>`, `SMTP_TIMEOUT_MS=10000` |
| Voting | `ELECTION_SIGNING_KEY_BITS=3072`, `VOTE_CAST_RATE_LIMIT_WINDOW_MS=60000`, `VOTE_CAST_RATE_LIMIT_MAX=10` |
| Blockchain | `ANCHOR_MAX_BATCH_SIZE=50`, `ANCHOR_CLAIM_TIMEOUT_SECONDS=120`; do not set `CHAIN_CONTRACT_ADDRESS` for a fresh deployment |
| Assistant | `ASSISTANT_PROVIDER=local-faq`, `ASSISTANT_RATE_LIMIT_WINDOW_MS=60000`, `ASSISTANT_RATE_LIMIT_MAX=10`, `DIALOGFLOW_LANGUAGE_CODE=en` |

`DEMO_PASSWORD` is optional and can remain blank. The demo seeder generates one when it is
not set. `DIALOGFLOW_PROJECT_ID`, `DIALOGFLOW_CLIENT_EMAIL`, and `DIALOGFLOW_PRIVATE_KEY`
are only needed when the optional Dialogflow provider is enabled; leave them unset for the
local FAQ. The face service example contains `FACE_SERVICE_KEY`,
`FACE_LANDMARKER_MODEL=models/face_landmarker.task`,
`FACE_CONSISTENCY_THRESHOLD=0.65`, and `NODE_ENV=development`; the root `dev:face` script
sets these values for its process. The client example contains only the optional
`VITE_ANONYMITY_DELAY_MIN_MS` and `VITE_ANONYMITY_DELAY_MAX_MS` presentation delays.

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
CREATE ROLE evoting_user LOGIN PASSWORD 'evoting_local_only';
CREATE DATABASE evoting_demo_db OWNER evoting_user;
```

3. Use `evoting_demo_db` in `server/.env`; never point the local chain deploy/resync demo at the verified `evoting_db`.
4. Run `npm run db:migrate:deploy` and `npm run db:seed`.

---

## Running the Application

```bash
# Both server and client concurrently
npm run dev

# Server, client, face service, and local Hardhat node (single command)
npm run dev:all

# Server only
npm run dev:server

# Client only
npm run dev:client
```

### Local Blockchain

The local API ledger is opt-in. The Quick Start uses `npm run dev:all` to start the API,
client, face service, and Hardhat node together, then `npm run chain:deploy` in another
terminal once the node is listening. Deployment identity is recorded in PostgreSQL; the
ACTIVE `ChainDeployment` row is authoritative. Configure `BLOCKCHAIN_ENABLED=true`,
`CHAIN_RPC_URL=http://127.0.0.1:8545`, `CHAIN_ID=31337`, `RELAYER_PRIVATE_KEY`, and
`ANCHOR_MAX_BATCH_SIZE=50`. `CHAIN_CONTRACT_ADDRESS` is only a first-run bootstrap when no
ACTIVE deployment exists. After `npm run chain:resync`, the running API reloads the new
address from the database without an environment edit or restart. Deploy and resync refuse
the verified `evoting_db`; use a separate disposable database and election for demos. The
deterministic Hardhat development key is public, for this local chain only, and must never
be used for real funds or production.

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
| `POST` | `/api/assistant/message` | — | Public FAQ/assistant response; request data is not logged |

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

## Device-held receipts and public verification

After casting, the browser offers a receipt containing the election title, device submission time, ballot reference (the encrypted ballot's full SHA-256 ciphertext hash), and its current anchoring/finalization status. The browser stores receipts only in `localStorage` under a user-and-election-specific key; the server does not retain a voter-to-ballot-reference mapping and cannot recover a lost receipt. The public verifier checks whether the referenced encrypted ballot was recorded and anchored and whether the election was finalized. A receipt does **not** reveal or prove the ballot's choice.

## Help assistant (Phase 8)

The floating assistant is available in public, voter, and admin layouts. Its FAQ source is [docs/USER_FLOWS.md](docs/USER_FLOWS.md), with structured entries in `server/src/assistant/faqData.ts`. The default `ASSISTANT_PROVIDER=local-faq` uses deterministic local phrase/keyword scoring and makes no external calls. If nothing matches, it lists the supported topics. The optional `dialogflow` provider uses the official Google Cloud Dialogflow ES client; it is enabled only with `ASSISTANT_PROVIDER=dialogflow` and all three server environment variables `DIALOGFLOW_PROJECT_ID`, `DIALOGFLOW_CLIENT_EMAIL`, and `DIALOGFLOW_PRIVATE_KEY`. If Dialogflow fails, the local FAQ answers instead. Credentials are never sent to the browser.

The anonymous endpoint is mounted before cookie parsing, request logging, CSRF, and authentication. It applies a configurable in-memory per-IP limit, sets `Cache-Control: no-store`, rejects extra request fields, and does not log the request or caller IP. The browser sends only the typed message and a random session ID, with cookies omitted; nothing is persisted as assistant history. The server redacts email addresses, 64-hex receipt references, token-shaped values, and six-digit codes before either provider sees the message. Do not share receipt codes, OTPs, tokens, or personal details in chat.

Export the FAQ as Dialogflow ES REST Intent resource JSON for import through the Dialogflow Intents API:

```powershell
npm run assistant:export-dialogflow -- --out .\dialogflow-intents.json
```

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
| 7 | Device Receipts, Verified Results & Admin Dashboard | ✅ Implemented |
| 8 | Help Assistant (local FAQ; optional Dialogflow) | ✅ Implemented |
| 9 | Deployment | 🔲 Planned |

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
