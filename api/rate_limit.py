"""api/rate_limit.py — Sliding-window rate limiter (Redis-backed when REDIS_URL is set)."""

import time
from collections import OrderedDict, deque
from threading import Lock

from fastapi import HTTPException, Request, status

from config import REDIS_URL

_redis = None
if REDIS_URL:
    import redis
    _redis = redis.Redis.from_url(REDIS_URL, decode_responses=True)


def get_client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for")
    if xff:
        first = xff.split(",")[0].strip()
        if first:
            return first
    return request.client.host if request.client else "unknown"


class SlidingWindowLimiter:
    def __init__(self, max_requests: int, window_seconds: int, max_keys: int = 4096):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.max_keys = max_keys
        self._hits: OrderedDict[str, deque[float]] = OrderedDict()
        self._lock = Lock()

    def check(self, key: str) -> None:
        if _redis is not None:
            rkey = f"finos:rl:{key}"
            count = _redis.incr(rkey)
            if count == 1:
                _redis.expire(rkey, self.window_seconds)
            if count > self.max_requests:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many requests — please wait a moment and try again.",
                )
            return

        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            q = self._hits.get(key)
            if q is None:
                q = deque()
                self._hits[key] = q
            else:
                self._hits.move_to_end(key)

            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= self.max_requests:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many requests — please wait a moment and try again.",
                )
            q.append(now)
            if len(self._hits) > self.max_keys:
                self._hits.popitem(last=False)


auth_limiter = SlidingWindowLimiter(max_requests=10, window_seconds=60)
chat_limiter = SlidingWindowLimiter(max_requests=20, window_seconds=60)