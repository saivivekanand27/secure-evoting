# SecureVote Face Service

Python 3.11 FastAPI service for MediaPipe Tasks FaceLandmarker and FaceNet embeddings.

## Start on Windows

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip setuptools wheel
.\.venv\Scripts\python.exe -m pip install numpy==1.26.4 pillow==10.2.0 torch==2.2.2 torchvision==0.17.2
.\.venv\Scripts\python.exe -m pip install --no-deps facenet-pytorch==2.6.0
.\.venv\Scripts\python.exe -m pip install requests==2.32.3 tqdm==4.67.1
.\.venv\Scripts\python.exe -m pip install mediapipe==0.10.21 fastapi==0.115.8 uvicorn==0.34.0 python-multipart==0.0.20 pytest==8.3.5 ruff==0.9.7 mypy==1.15.0
.\.venv\Scripts\python.exe scripts/download_models.py
$env:FACE_SERVICE_KEY="replace-with-at-least-32-random-characters"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001
```

The service binds to loopback and requires `X-Service-Key`. It stores no images or embeddings.

## Match-only verification and deferred liveness

The service checks image quality and compares face embeddings; it does not perform active liveness or movement challenges. **A photo of a face shown on a screen may pass.** Liveness detection is deferred future work and this service is not a certified presentation-attack detector.

## Calibration

```powershell
.\.venv\Scripts\python.exe scripts/calibrate.py --images C:\gitignored\face-calibration --target-far 0.001
```

Images must remain outside the repository. The shipped 0.82 match threshold is provisional because webcam conditions differ from controlled datasets.

## Privacy

The browser performs face positioning locally. It uploads only the explicitly captured enrollment or verification frames to Node; Node forwards those frames to this loopback service. Frames and embeddings are processed in memory only and are not retained. Node encrypts enrolled templates with AES-256-GCM.
