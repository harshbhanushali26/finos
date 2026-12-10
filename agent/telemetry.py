"""agent/telemetry.py — Structured per-turn logging for routing, latency, and token usage."""

import json
import logging
import time

logger = logging.getLogger("finos.agent")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)


def log_turn(
    *,
    user_id: int,
    route: str,
    intent: str | None,
    tools_called: list[str],
    prompt_tokens: int,
    completion_tokens: int,
    start_time: float,
) -> None:
    latency_ms = round((time.perf_counter() - start_time) * 1000, 1)
    payload = {
        "user_id": user_id,
        "route": route,
        "intent": intent,
        "tools": tools_called,
        "prompt_tokens": prompt_tokens,
        "completion_tokens": completion_tokens,
        "latency_ms": latency_ms,
    }
    logger.info("agent_turn %s", json.dumps(payload))