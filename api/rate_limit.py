"""api/rate_limit.py — Minimal in-memory sliding-window rate limiter."""

import time
from collections import defaultdict, deque
from threading import Lock
from fastapi import HTTPException, status


class SlidingWindowLimiter:
    def __init__(self, max_requests: int, window_seconds: int):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            q = self._hits[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= self.max_requests:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many requests — please wait a moment and try again.",
                )
            q.append(now)


auth_limiter = SlidingWindowLimiter(max_requests=10, window_seconds=60)
chat_limiter = SlidingWindowLimiter(max_requests=20, window_seconds=60)