import numpy as np

from app.pipeline.quality import quality_metrics


def test_quality_metrics_report_brightness_sharpness_and_pose():
    rgb = np.full((480, 640, 3), 128, dtype=np.uint8)
    metrics = quality_metrics(rgb, 1, (2.0, 3.0, 1.0))
    assert metrics["face_count"] == 1
    assert metrics["brightness"] == 128.0
    assert metrics["yaw"] == 3.0
