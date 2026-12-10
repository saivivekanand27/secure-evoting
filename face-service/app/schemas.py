from typing import Literal

from pydantic import BaseModel


class FrameMetrics(BaseModel):
    face_count: int
    face_size_ratio: float | None = None
    sharpness: float | None = None
    brightness: float | None = None
    yaw: float | None = None
    pitch: float | None = None
    roll: float | None = None


class FrameResult(BaseModel):
    frame_index: int
    usable: bool
    rejection_reason: str | None = None
    metrics: FrameMetrics


class ModelInfo(BaseModel):
    name: str
    version: str
    embedding_dim: int


class AnalyzeResult(BaseModel):
    frame_results: list[FrameResult]
    usable_embeddings: list[list[float]]
    consistency_score: float
    aggregate_issues: list[str]
    model: ModelInfo


class HealthResult(BaseModel):
    status: Literal["ready", "starting", "error"]
    landmarker_ready: bool
    embedder_ready: bool


