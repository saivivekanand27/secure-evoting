import argparse
from pathlib import Path

import numpy as np
from PIL import Image

from app.models.embedder import FaceEmbedder

parser = argparse.ArgumentParser()
parser.add_argument("--images", required=True, help="Directory with one subdirectory per person")
parser.add_argument("--target-far", type=float, default=0.001)
args = parser.parse_args()

root = Path(args.images)
embedder = FaceEmbedder()
genuine: list[float] = []
impostor: list[float] = []
by_person: dict[str, list[np.ndarray]] = {}

for person_dir in sorted(path for path in root.iterdir() if path.is_dir()):
    vectors = []
    for image_path in sorted(person_dir.glob("*.jpg")):
        vector = embedder.embed(np.asarray(Image.open(image_path).convert("RGB")))
        if vector is not None:
            vectors.append(vector)
    if vectors:
        by_person[person_dir.name] = vectors

people = list(by_person)
for index, person in enumerate(people):
    vectors = by_person[person]
    for left in range(len(vectors)):
        for right in range(left + 1, len(vectors)):
            genuine.append(
                float(
                    np.dot(vectors[left], vectors[right])
                    / (np.linalg.norm(vectors[left]) * np.linalg.norm(vectors[right]))
                )
            )
    for other in people[index + 1 :]:
        for left in vectors:
            for right in by_person[other]:
                impostor.append(float(np.dot(left, right) / (np.linalg.norm(left) * np.linalg.norm(right))))

if not genuine or not impostor:
    raise SystemExit("Calibration needs at least two people with multiple images")
thresholds = np.linspace(-1.0, 1.0, 4001)
best = None
for threshold in thresholds:
    far = float(np.mean(np.asarray(impostor) >= threshold))
    frr = float(np.mean(np.asarray(genuine) < threshold))
    eer = (far + frr) / 2.0
    if far <= args.target_far and (best is None or eer < best[0]):
        best = (eer, far, frr, float(threshold))

print("Genuine mean:", float(np.mean(genuine)))
print("Impostor mean:", float(np.mean(impostor)))
if best:
    eer, far, frr, threshold = best
    print("Target FAR threshold:", threshold)
    print("FAR:", far)
    print("FRR:", frr)
    print("EER approximation:", eer)
else:
    print("No threshold met the target FAR; inspect the distributions before changing defaults.")
print("LFW and webcam conditions differ; this result is not an accuracy claim.")
