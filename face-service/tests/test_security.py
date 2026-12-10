import hmac
import os


def test_constant_time_service_key_comparison():
    os.environ["FACE_SERVICE_KEY"] = "a" * 32
    key = os.environ["FACE_SERVICE_KEY"]
    assert hmac.compare_digest(key, "a" * 32)
    assert not hmac.compare_digest(key, "b" * 32)
