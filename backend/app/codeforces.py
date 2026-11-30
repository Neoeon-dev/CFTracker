"""Codeforces public API client.

Codeforces allows roughly one request every two seconds per client. All calls
from this process go through a shared pacer so concurrent syncs cannot trip
the limit, and transient failures are retried with backoff.
"""

import asyncio
import logging
import time
from collections.abc import AsyncIterator
from datetime import datetime, timezone

import httpx

log = logging.getLogger("cfquest.codeforces")

BASE_URL = "https://codeforces.com/api"


class CodeforcesError(RuntimeError):
    """Codeforces rejected the request (bad handle, etc.). Message is user-safe."""


class CodeforcesUnavailable(CodeforcesError):
    """Network failure, timeout, rate limit or 5xx after retries."""


def problem_url(contest_id: int, index: str) -> str:
    if contest_id >= 100000:
        return f"https://codeforces.com/gym/{contest_id}/problem/{index}"
    return f"https://codeforces.com/problemset/problem/{contest_id}/{index}"


class _Pacer:
    def __init__(self, interval: float) -> None:
        self.interval = interval
        self._lock = asyncio.Lock()
        self._last = 0.0

    async def wait(self) -> None:
        async with self._lock:
            delay = self._last + self.interval - time.monotonic()
            if delay > 0:
                await asyncio.sleep(delay)
            self._last = time.monotonic()


_pacer = _Pacer(2.05)


class CodeforcesClient:
    def __init__(self, transport: httpx.AsyncBaseTransport | None = None, *, pace: bool = True,
                 retries: int = 2, timeout: float = 30) -> None:
        self._transport = transport
        self._pace = pace
        self._retries = retries
        self._timeout = timeout

    async def _get(self, method: str, params: dict) -> object:
        last_error = "Codeforces is unavailable right now."
        for attempt in range(self._retries + 1):
            if self._pace:
                await _pacer.wait()
            try:
                async with httpx.AsyncClient(timeout=self._timeout, transport=self._transport) as client:
                    response = await client.get(f"{BASE_URL}/{method}", params=params)
            except httpx.HTTPError as exc:
                last_error = "Could not reach Codeforces. Please try again shortly."
                log.warning("codeforces request failed", extra={"fields": {"method": method, "error": repr(exc), "attempt": attempt}})
            else:
                # Codeforces reports failures (e.g. unknown handle) as HTTP 400
                # with a JSON body, so read the body before the status code.
                try:
                    data = response.json()
                except ValueError:
                    data = {}
                comment = str(data.get("comment") or "")
                if data.get("status") == "OK":
                    return data["result"]
                rate_limited = response.status_code == 429 or "limit exceeded" in comment.lower()
                if rate_limited:
                    last_error = "Codeforces is rate-limiting requests. Try again in a few seconds."
                elif response.status_code >= 500 or not data:
                    last_error = f"Codeforces is unavailable right now (HTTP {response.status_code})."
                else:
                    raise CodeforcesError(comment.removeprefix("handle: ").removeprefix("handles: ") or "Codeforces rejected the request")
                log.warning("codeforces transient error", extra={"fields": {"method": method, "status": response.status_code, "attempt": attempt}})
            if attempt < self._retries and self._pace:
                await asyncio.sleep(2 * (attempt + 1))
        raise CodeforcesUnavailable(last_error)

    async def user_info(self, handle: str) -> dict:
        result = await self._get("user.info", {"handles": handle})
        if not result:
            raise CodeforcesError(f"User with handle {handle} not found")
        return result[0]  # type: ignore[index]

    async def user_status(self, handle: str, start: int, count: int) -> list[dict]:
        return await self._get("user.status", {"handle": handle, "from": start, "count": count})  # type: ignore[return-value]

    async def user_rating(self, handle: str) -> list[dict]:
        return await self._get("user.rating", {"handle": handle})  # type: ignore[return-value]

    async def problemset(self) -> dict:
        return await self._get("problemset.problems", {})  # type: ignore[return-value]

    async def submissions(self, handle: str, page_size: int, *, stop_at_id: int | None,
                          cutoff_utc: datetime | None) -> AsyncIterator[list[dict]]:
        """Yield pages of submissions, newest first.

        Stops when it reaches `stop_at_id` (already stored) or `cutoff_utc`.
        With neither, walks the whole history.
        """
        start = 1
        while True:
            batch = await self.user_status(handle, start, page_size)
            if not batch:
                return
            page: list[dict] = []
            stop = False
            for sub in batch:
                if stop_at_id is not None and int(sub["id"]) <= stop_at_id:
                    stop = True
                    break
                created = datetime.fromtimestamp(sub["creationTimeSeconds"], tz=timezone.utc)
                if cutoff_utc is not None and created < cutoff_utc:
                    stop = True
                    break
                page.append(sub)
            if page:
                yield page
            if stop or len(batch) < page_size:
                return
            start += page_size


_default_client = CodeforcesClient()


def get_codeforces() -> CodeforcesClient:
    """FastAPI dependency (overridden in tests)."""
    return _default_client
