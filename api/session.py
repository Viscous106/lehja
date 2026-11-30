"""Session hub: counts sockets and enforces the live-mode cost guard.

Limits only apply to live sessions (they spend provider credit). Demo replay
is free, so any number of judges can run it at once.
"""

from __future__ import annotations

import time
from collections import defaultdict, deque
from dataclasses import dataclass, field


@dataclass
class Stats:
    sockets_total: int = 0
    demo_runs: int = 0
    live_sessions_total: int = 0
    rejected_live: int = 0
    tone_ms: deque = field(default_factory=lambda: deque(maxlen=200))
    # Reaction check feedback: counts of "tag state|intent|reaction" shared by readers who opted in.
    # Counts only: no text, no audio, no images, no per-person data.
    reactions: dict = field(default_factory=dict)

    def snapshot(self, active: int, live_active: int) -> dict:
        tone = sorted(self.tone_ms)

        def pct(p: float) -> float | None:
            if not tone:
                return None
            return tone[min(len(tone) - 1, int(p * len(tone)))]

        return {
            "active_sockets": active,
            "active_live": live_active,
            "sockets_total": self.sockets_total,
            "demo_runs": self.demo_runs,
            "live_sessions_total": self.live_sessions_total,
            "rejected_live": self.rejected_live,
            "tone_ms_p50": pct(0.5),
            "tone_ms_p95": pct(0.95),
            "reactions": dict(sorted(self.reactions.items())),
        }


def _sweep(by_ip: dict[str, deque], now: float, every: int = 256) -> None:
    """Drop IPs with nothing in the last hour, now and then, so many one-off addresses
    can't grow these maps without bound."""
    _sweep.calls = getattr(_sweep, "calls", 0) + 1
    if _sweep.calls % every:
        return
    for ip in [k for k, d in by_ip.items() if not d or now - d[-1] > 3600]:
        del by_ip[ip]


class SessionHub:
    def __init__(self, max_live: int, per_hour_per_ip: int, clock=time.monotonic):
        self.max_live = max_live
        self.per_hour_per_ip = per_hour_per_ip
        self.clock = clock
        self.active = 0
        self.live_active = 0
        self._live_starts: dict[str, deque] = defaultdict(deque)
        self.stats = Stats()

    def open(self) -> None:
        self.active += 1
        self.stats.sockets_total += 1

    def close(self) -> None:
        self.active = max(0, self.active - 1)

    def try_start_live(self, ip: str) -> str | None:
        """Returns None if allowed, else a reason code for the client."""
        now = self.clock()
        _sweep(self._live_starts, now)  # before the lookup, so this IP's deque stays attached
        starts = self._live_starts[ip]
        while starts and now - starts[0] > 3600:
            starts.popleft()
        if self.live_active >= self.max_live:
            self.stats.rejected_live += 1
            return "busy"
        if len(starts) >= self.per_hour_per_ip:
            self.stats.rejected_live += 1
            return "rate_limited"
        starts.append(now)
        self.live_active += 1
        self.stats.live_sessions_total += 1
        return None

    def end_live(self) -> None:
        self.live_active = max(0, self.live_active - 1)

    def snapshot(self) -> dict:
        return self.stats.snapshot(self.active, self.live_active)


class IpLimiter:
    """Allow at most ``per_hour`` events per IP in any rolling hour. Used for paid calls that are
    not tied to a live session (spoken replies), so a public link cannot be used to burn credit."""

    def __init__(self, per_hour: int, clock=time.monotonic, max_ips: int = 10_000):
        self.per_hour, self.clock, self.max_ips = per_hour, clock, max_ips
        self._hits: dict[str, deque] = defaultdict(deque)

    def allow(self, ip: str) -> bool:
        now = self.clock()
        _sweep(self._hits, now)
        if ip not in self._hits and len(self._hits) >= self.max_ips:
            # Many one-off addresses (or made-up X-Forwarded-For values): sweep now, and refuse
            # newcomers while the map is still full, so memory stays bounded.
            _sweep(self._hits, now, every=1)
            if len(self._hits) >= self.max_ips:
                return False
        hits = self._hits[ip]
        while hits and now - hits[0] > 3600:
            hits.popleft()
        if len(hits) >= self.per_hour:
            return False
        hits.append(now)
        return True
