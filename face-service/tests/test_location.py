from types import SimpleNamespace

import pytest

from app.pipeline.location import face_bounds


def points(left: float, top: float, right: float, bottom: float):
    return [
        SimpleNamespace(x=left, y=top),
        SimpleNamespace(x=right, y=bottom),
    ]


def test_face_bounds_returns_normalized_box_and_center():
    bounds = face_bounds(points(0.35, 0.3, 0.65, 0.7))

    assert bounds == pytest.approx((0.12, 0.5, 0.5))
