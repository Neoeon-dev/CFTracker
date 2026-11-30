"""Small in-process sliding-window rate limiter.

Good enough for a single API instance. If you run several instances, move this
to a shared store (e.g. Redis) so limits apply across them.
"""

import time
from collections import defaultdict, deque
from threading import Lock

from .errors import RateLimited


class RateLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str, limit: int, window_seconds: float) -> None:
        now = time.monotonic()
        with self._lock:
            hits = self._hits[key]
            while hits and hits[0] <= now - window_seconds:
                hits.popleft()
            if len(hits) >= limit:
                retry = max(1, int(window_seconds - (now - hits[0])) + 1)
                raise RateLimited(f"Too many requests. Try again in {retry}s.", retry_after=retry)
            hits.append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


limiter = RateLimiter()
