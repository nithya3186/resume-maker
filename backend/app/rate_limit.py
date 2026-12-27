import math
import threading
import time
from collections import defaultdict, deque

from fastapi import Depends, HTTPException, Request, status

from app.auth import get_current_user
from app.config import settings
from app.models import User

_lock = threading.Lock()
_buckets: dict[str, deque[float]] = defaultdict(deque)
_last_prune = 0.0
_PRUNE_INTERVAL_SECONDS = 300.0


def reset_rate_limits() -> None:
    """Clear all in-memory rate limit buckets (intended for tests)."""
    global _last_prune
    with _lock:
        _buckets.clear()
        _last_prune = 0.0


def _prune_stale_buckets(now: float, max_age: float) -> None:
    global _last_prune
    if now - _last_prune < _PRUNE_INTERVAL_SECONDS:
        return
    stale_keys = [key for key, dq in _buckets.items() if not dq or (now - dq[-1]) > max_age]
    for key in stale_keys:
        del _buckets[key]
    _last_prune = now


def _enforce_limit(key: str, max_requests: int, window_seconds: int) -> None:
    now = time.monotonic()
    cutoff = now - window_seconds
    with _lock:
        _prune_stale_buckets(now, window_seconds)
        bucket = _buckets[key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= max_requests:
            retry_after = max(1, math.ceil(window_seconds - (now - bucket[0])))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Rate limit exceeded. Please try again later.",
                headers={"Retry-After": str(retry_after)},
            )
        bucket.append(now)


def _get_client_ip(request: Request) -> str:
    if settings.TRUST_PROXY_HEADERS:
        forwarded_for = request.headers.get("x-forwarded-for", "")
        if forwarded_for:
            # Behind a single reverse proxy (e.g. Render), the rightmost IP is the one
            # appended by the trusted proxy and cannot be spoofed by client headers.
            last_ip = forwarded_for.split(",")[-1].strip()
            if last_ip:
                return last_ip
    return request.client.host if request.client else "unknown"


def rate_limit_by_ip(scope: str, max_requests: int, window_seconds: int):
    """In-memory sliding-window rate limiter keyed by client IP.

    Note: In multi-worker or multi-instance deployments, replace with a
    shared store (e.g., Redis) so limits apply globally.
    """

    def dependency(request: Request) -> None:
        _enforce_limit(f"{scope}:ip:{_get_client_ip(request)}", max_requests, window_seconds)

    return dependency


def rate_limit_by_user(scope: str, max_requests: int, window_seconds: int):
    """In-memory sliding-window rate limiter keyed by authenticated user ID."""

    def dependency(current_user: User = Depends(get_current_user)) -> None:
        _enforce_limit(f"{scope}:user:{current_user.id}", max_requests, window_seconds)

    return dependency
