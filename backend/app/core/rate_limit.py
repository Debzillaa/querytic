from collections import defaultdict, deque
import math
from threading import Lock
import time

from fastapi import HTTPException, Request, status


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter (single-process)."""

    def __init__(self, max_requests: int, window_seconds: int) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= self.max_requests:
                remaining = self.window_seconds - (now - bucket[0])
                retry_after = max(1, math.ceil(remaining))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many requests. Please slow down and try again shortly.",
                    headers={"Retry-After": str(retry_after)},
                )

            bucket.append(now)

    def reset(self) -> None:
        """Clear tracked timestamps (useful in tests)."""
        with self._lock:
            self._hits.clear()


# Adjust limits as needed; 10/min protects both auth endpoints and free-tier LLM quota
auth_rate_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=60)
llm_rate_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=60)


def enforce_auth_rate_limit(request: Request) -> None:
    """Throttle auth attempts by client IP (only trust X-Forwarded-For behind a known proxy)."""
    client_ip = request.client.host if request.client else "unknown"
    auth_rate_limiter.check(f"auth:{client_ip}")