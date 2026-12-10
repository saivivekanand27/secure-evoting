import numpy as np
from PIL import Image


def align_eye_crop(rgb: np.ndarray, left_eye: tuple[float, float], right_eye: tuple[float, float]) -> np.ndarray:
    left = np.asarray(left_eye, dtype=np.float32)
    right = np.asarray(right_eye, dtype=np.float32)
    dx = right[0] - left[0]
    dy = right[1] - left[1]
    angle = float(np.degrees(np.arctan2(dy, dx)))
    center = tuple(((left + right) / 2).astype(np.float32))
    pil = Image.fromarray(rgb)
    rotated = pil.rotate(-angle, center=center, resample=Image.Resampling.BICUBIC)
    arr = np.asarray(rotated)
    eye_distance = float(np.linalg.norm(right - left))
    side = max(20, int(eye_distance * 4.2))
    cx, cy = int(center[0]), int(center[1])
    x1, y1 = max(0, cx - side // 2), max(0, cy - side // 2)
    x2, y2 = min(arr.shape[1], cx + side // 2), min(arr.shape[0], cy + side // 2)
    crop = arr[y1:y2, x1:x2]
    if crop.shape[0] == 0 or crop.shape[1] == 0:
        raise ValueError("Invalid aligned crop")
    return np.asarray(Image.fromarray(crop).resize((160, 160), Image.Resampling.BICUBIC))
