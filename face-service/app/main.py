import hmac
import io
import os
from contextlib import asynccontextmanager
from typing import Annotated, Optional

import numpy as np
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError

from .config import Settings
from .models.embedder import FaceEmbedder
from .models.landmarker import FaceLandmarker
from .pipeline.analyze import consistency_score
from .pipeline.location import face_bounds
from .pipeline.quality import quality_metrics
from .schemas import (
    AnalyzeResult,
    FrameMetrics,
    FrameResult,
    HealthResult,
    ModelInfo,
)

settings = Settings.from_env()

landmarker: FaceLandmarker | None = None
embedder: FaceEmbedder | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global landmarker, embedder
    if not settings.service_key or len(settings.service_key) < 32:
        raise RuntimeError("FACE_SERVICE_KEY must be at least 32 characters")
    landmarker = FaceLandmarker(settings.landmarker_model)
    embedder = FaceEmbedder()
    yield


show_docs = os.getenv("NODE_ENV", "development") == "development"
app = FastAPI(
    title="SecureVote Face Service", lifespan=lifespan, docs_url="/docs" if show_docs else None, redoc_url=None
)


def require_service_key(x_service_key: Annotated[str | None, Header()] = None) -> None:
    if not x_service_key or not hmac.compare_digest(x_service_key, settings.service_key):
        raise HTTPException(status_code=401, detail="Invalid service key")


def pose_from_matrix(matrix) -> tuple[float, float, float] | None:
    if matrix is None:
        return None
    data = np.asarray(matrix)
    if data.shape != (4, 4):
        return None
    r = data[:3, :3]
    sy = float(np.sqrt(r[0, 0] * r[0, 0] + r[1, 0] * r[1, 0]))
    singular = sy < 1e-6
    if singular:
        x = float(np.degrees(np.arctan2(-r[1, 2], r[1, 1])))
        y = float(np.degrees(np.arctan2(-r[2, 0], sy)))
        z = 0.0
    else:
        x = float(np.degrees(np.arctan2(r[2, 1], r[2, 2])))
        y = float(np.degrees(np.arctan2(-r[2, 0], sy)))
        z = float(np.degrees(np.arctan2(r[1, 0], r[0, 0])))
    return x, y, z


def decode_jpeg(data: bytes, index: int) -> np.ndarray:
    if len(data) > settings.max_frame_bytes:
        raise HTTPException(status_code=400, detail=f"Frame {index} exceeds size limit")
    if len(data) < 3 or data[:3] != b"\xff\xd8\xff":
        raise HTTPException(status_code=422, detail=f"Frame {index} is not JPEG")
    try:
        with Image.open(io.BytesIO(data)) as image:
            width, height = image.size
            if width * height > settings.max_pixels:
                raise HTTPException(status_code=400, detail=f"Frame {index} pixel count exceeds limit")
            if width < 32 or height < 32 or width > 4096 or height > 4096:
                raise HTTPException(status_code=400, detail=f"Frame {index} dimensions are invalid")
            image.load()
            rgb = np.asarray(ImageOps.exif_transpose(image).convert("RGB"), dtype=np.uint8)
            return rgb
    except (UnidentifiedImageError, OSError) as exc:
        raise HTTPException(status_code=422, detail=f"Frame {index} is not a valid image") from exc


@app.get("/health", response_model=HealthResult)
async def health(_: Annotated[None, Depends(require_service_key)]):
    return HealthResult(
        status="ready" if landmarker and embedder else "starting",
        landmarker_ready=landmarker is not None,
        embedder_ready=embedder is not None,
    )


@app.post("/v1/analyze", response_model=AnalyzeResult)
async def analyze(
    frames: Annotated[list[UploadFile], File(...)],
    _: Annotated[None, Depends(require_service_key)] = None,
):
    if len(frames) < 1 or len(frames) > settings.max_frames:
        raise HTTPException(status_code=400, detail="Frame count must be between 1 and 15")

    frame_results: list[FrameResult] = []
    usable_embeddings: list[list[float]] = []
    issues: set[str] = set()

    if landmarker is None or embedder is None:
        raise HTTPException(status_code=503, detail="Models are not ready")

    for index, upload in enumerate(frames):
        data = await upload.read()
        rgb = decode_jpeg(data, index)
        detected = landmarker.detect(rgb)
        face_count = len(detected.face_landmarks)

        metrics = quality_metrics(rgb, face_count)
        reason: str | None = None
        face_size_ratio: Optional[float]

        if face_count == 0:
            face_size_ratio = None
            reason = "NO_FACE"
        elif face_count > 1:
            face_size_ratio = None
            reason = "MULTIPLE_FACES"
        else:
            landmarks = detected.face_landmarks[0]
            bounds = face_bounds(landmarks)
            if bounds is None:
                face_size_ratio = None
                reason = "PARTIAL_FACE"
            else:
                computed_ratio = bounds[0]
                face_size_ratio = float(computed_ratio)
                if computed_ratio < settings.min_face_size_ratio:
                    reason = "TOO_SMALL"
                elif computed_ratio > settings.max_face_size_ratio:
                    reason = "TOO_SMALL"
                else:
                    brightness = metrics["brightness"]
                    if brightness is not None and brightness < settings.min_brightness:
                        reason = "TOO_DARK"
                    elif brightness is not None and brightness > settings.max_brightness:
                        reason = "TOO_BRIGHT"
                    else:
                        sharpness = metrics["sharpness"]
                        if sharpness is not None and sharpness < settings.min_sharpness:
                            reason = "BLURRY"

            pose = pose_from_matrix(
                detected.facial_transformation_matrixes[0] if detected.facial_transformation_matrixes else None
            )
            if pose:
                pitch, yaw, roll = pose
                metrics.update({"yaw": yaw, "pitch": pitch, "roll": roll})
                if abs(yaw) > settings.max_yaw_degrees:
                    reason = reason or "NOT_FRONTAL"
                if abs(pitch) > settings.max_pitch_degrees:
                    reason = reason or "NOT_FRONTAL"
                if abs(roll) > settings.max_roll_degrees:
                    reason = reason or "NOT_FRONTAL"

        if reason:
            issues.add(reason)

        embedding: list[float] | None = None
        if reason is None:
            vector = embedder.embed(rgb)
            if vector is not None:
                embedding = [float(value) for value in vector]
                usable_embeddings.append(embedding)
            else:
                reason = "NO_FACE"
                issues.add(reason)

        frame_results.append(
            FrameResult(
                frame_index=index,
                usable=reason is None,
                rejection_reason=reason,
                metrics=FrameMetrics(
                    face_count=face_count,
                    face_size_ratio=face_size_ratio,
                    sharpness=metrics["sharpness"],
                    brightness=metrics["brightness"],
                    yaw=metrics.get("yaw"),
                    pitch=metrics.get("pitch"),
                    roll=metrics.get("roll"),
                ),
            )
        )

    consistency = consistency_score(usable_embeddings)
    if len(usable_embeddings) >= 2 and consistency < settings.consistency_threshold:
        issues.add("IDENTITY_INCONSISTENT")

    return AnalyzeResult(
        frame_results=frame_results,
        usable_embeddings=usable_embeddings,
        consistency_score=consistency,
        aggregate_issues=sorted(issues),
        model=ModelInfo(name=embedder.name, version=embedder.version, embedding_dim=embedder.embedding_dim),
    )
