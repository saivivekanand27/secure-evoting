import hmac

from fastapi import Header, HTTPException


async def require_service_key(x_service_key: str | None = Header(default=None), service_key: str = "") -> None:
    if not x_service_key or not hmac.compare_digest(x_service_key, service_key):
        raise HTTPException(status_code=401, detail="Invalid service key")
