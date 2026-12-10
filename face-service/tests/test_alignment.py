import numpy as np

from app.pipeline.alignment import align_eye_crop


def test_alignment_returns_160_square_crop():
    rgb = np.zeros((480, 640, 3), dtype=np.uint8)
    rgb[:] = 128
    crop = align_eye_crop(rgb, (220.0, 240.0), (420.0, 240.0))
    assert crop.shape == (160, 160, 3)
