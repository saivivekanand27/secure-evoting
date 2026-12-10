import cv2
import numpy as np


def quality_metrics(rgb: np.ndarray, face_count: int, pose: tuple[float, float, float] | None = None) -> dict:
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    brightness = float(np.mean(gray))
    sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    pitch, yaw, roll = pose if pose else (None, None, None)
    return {
        "face_count": face_count,
        "sharpness": sharpness,
        "brightness": brightness,
        "yaw": yaw,
        "pitch": pitch,
        "roll": roll,
    }
