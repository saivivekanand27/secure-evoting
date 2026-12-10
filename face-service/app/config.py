import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    service_key: str
    landmarker_model: str = "models/face_landmarker.task"
    min_face_size_ratio: float = 0.18
    max_face_size_ratio: float = 0.95
    min_brightness: float = 45.0
    max_brightness: float = 220.0
    min_sharpness: float = 45.0
    max_yaw_degrees: float = 25.0
    max_pitch_degrees: float = 22.0
    max_roll_degrees: float = 20.0
    consistency_threshold: float = 0.65
    max_frames: int = 15
    max_frame_bytes: int = 2 * 1024 * 1024
    max_pixels: int = 12_000_000
    host: str = "127.0.0.1"
    port: int = 8001

    @classmethod
    def from_env(cls) -> "Settings":
        key = os.getenv("FACE_SERVICE_KEY", "")
        if len(key) < 32:
            raise RuntimeError("FACE_SERVICE_KEY must be at least 32 characters")
        return cls(
            service_key=key,
            landmarker_model=os.getenv("FACE_LANDMARKER_MODEL", "models/face_landmarker.task"),
            consistency_threshold=float(os.getenv("FACE_CONSISTENCY_THRESHOLD", "0.65")),
        )
