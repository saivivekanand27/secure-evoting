# Phase 3 Implementation Plan (As Built)

## Verified Toolchain
- Python 3.11.9
- MediaPipe 0.10.21
- FaceLandmarker Tasks API
- PyTorch 2.2.2+cpu
- torchvision 0.17.2
- facenet-pytorch 2.6.0
- NumPy 1.26.4
- Pillow 10.2.0
- FastAPI 0.115.8
- Uvicorn 0.34.0
- facenet-pytorch installed with --no-deps because Pillow 10.2.x conflicts with the package's resolver metadata; requests and tqdm supplied explicitly.

## Architecture
- Browser performs face positioning locally and sends only explicitly captured frames to the Node API.
- Node validates policy, envelopes templates, runs matching and duplicate detection, and records attempts.
- Python receives captured multipart frames and returns server-authoritative quality/embedding data.
- Enrollment and verification are match-only. Active liveness/PAD is deferred; a screen-displayed photo may pass.
- AES-GCM templates use voterId and modelVersion AAD.

## Main File Groups
- face-service: FastAPI app, Tasks landmarker, MTCNN/FaceNet embedder, quality module, tests, models scripts.
- server Prisma: FaceProfile, FaceChallenge, FaceAttempt and enums/migration.
- server services: encryption, face client, enrollment, verification, duplicate detection, challenge and admin reset.
- server routes/controllers/validators: all voter/admin face endpoints.
- client: camera hook, local MediaPipe positioning, automatic/manual capture, consent components, enrollment/security/admin pages and navigation.
- docs/tests: contract, integration, calibration and Phase 3 handoff.

## Critical Risks
- Liveness/PAD is deferred; photo spoofing risk must be disclosed.
- Challenge replay and expiry must be atomic.
- No embeddings or frames may enter logs, errors, audit metadata or responses.
- Re-enrollment must be blocked for ACTIVE eligibility and require password.
- Service failures must produce SERVICE_ERROR and feed the later risk engine without a fixed-count face lockout.
- Duplicate matching must avoid identity disclosure while retaining admin audit evidence.
