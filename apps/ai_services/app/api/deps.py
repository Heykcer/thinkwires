import hashlib
import hmac
import logging
import os
import time
from typing import Optional
from fastapi import Header, HTTPException, Request, status
from app.config import settings

logger = logging.getLogger("thinkwires.ai_services.security")

MAX_SIGNATURE_SKEW_SECONDS = 300


async def verify_internal_api_key(
    request: Request,
    x_internal_ai_key: Optional[str] = Header(None, alias="X-Internal-AI-Key"),
    x_internal_ai_timestamp: Optional[str] = Header(None, alias="X-Internal-AI-Timestamp"),
    x_internal_ai_signature: Optional[str] = Header(None, alias="X-Internal-AI-Signature"),
) -> str:
    """
    Enforces service-to-service authentication for internal AI microservice endpoints.
    Uses hmac.compare_digest() for constant-time comparison against timing attacks,
    plus HMAC-SHA256 request signing & anti-replay timestamp verification when provided
    (or unconditionally when AI_STRICT_HMAC=true).
    """
    expected_secret = settings.INTERNAL_AI_SECRET
    if not expected_secret:
        logger.error("[Security] INTERNAL_AI_SECRET is not configured on the AI microservice.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal service authentication misconfigured.",
        )

    if not x_internal_ai_key or not isinstance(x_internal_ai_key, str) or not x_internal_ai_key.strip():
        logger.warning("[Security] Rejected AI service request: Missing X-Internal-AI-Key header.")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Missing X-Internal-AI-Key header.",
        )

    secret = expected_secret.strip()

    # Constant-time comparison to prevent side-channel timing leaks
    if not hmac.compare_digest(x_internal_ai_key.strip(), secret):
        logger.warning("[Security] Rejected AI service request: Invalid X-Internal-AI-Key header.")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication failed. Invalid X-Internal-AI-Key header.",
        )

    strict_hmac = os.getenv("AI_STRICT_HMAC", "").lower() == "true"
    has_sig_headers = bool(x_internal_ai_signature or x_internal_ai_timestamp)

    if strict_hmac or has_sig_headers:
        if not x_internal_ai_signature or not x_internal_ai_timestamp:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication failed. Incomplete HMAC signature headers.",
            )

        try:
            ts = int(x_internal_ai_timestamp.strip())
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication failed. Invalid request timestamp.",
            )

        if abs(time.time() - ts) > MAX_SIGNATURE_SKEW_SECONDS:
            logger.warning("[Security] Rejected AI service request: Expired/replayed timestamp.")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication failed. Request timestamp expired.",
            )

        content_type = (request.headers.get("content-type") or "").lower()
        if "multipart/form-data" in content_type:
            body_digest = "multipart"
        else:
            raw_body = await request.body()
            body_digest = hashlib.sha256(raw_body).hexdigest()

        canonical = f"{ts}.{request.method.upper()}.{request.url.path}.{body_digest}"
        expected_sig = hmac.new(
            secret.encode("utf-8"),
            canonical.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

        if not hmac.compare_digest(x_internal_ai_signature.strip(), expected_sig):
            logger.warning("[Security] Rejected AI service request: Invalid HMAC signature.")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication failed. Invalid request signature.",
            )

    return x_internal_ai_key.strip()
