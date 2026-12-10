import argparse
import hashlib
from pathlib import Path
from urllib.request import urlretrieve

MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task"
EXPECTED_SHA256 = "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff"

parser = argparse.ArgumentParser()
parser.add_argument("--output", default="models/face_landmarker.task")
args = parser.parse_args()

output = Path(args.output)
output.parent.mkdir(parents=True, exist_ok=True)
urlretrieve(MODEL_URL, output)
digest = hashlib.sha256(output.read_bytes()).hexdigest()
if digest != EXPECTED_SHA256:
    output.unlink(missing_ok=True)
    raise SystemExit(f"SHA-256 mismatch: expected {EXPECTED_SHA256}, got {digest}")
print(f"Verified MediaPipe FaceLandmarker model: {output} ({digest})")
