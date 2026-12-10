import io

import numpy as np
from PIL import Image

from app.main import decode_jpeg


def test_decode_jpeg_accepts_browser_generated_jpeg():
    buffer = io.BytesIO()
    Image.fromarray(np.full((480, 640, 3), 128, dtype=np.uint8), mode="RGB").save(
        buffer, format="JPEG", quality=82
    )

    rgb = decode_jpeg(buffer.getvalue(), 0)

    assert rgb.shape == (480, 640, 3)
    assert rgb.dtype == np.uint8
