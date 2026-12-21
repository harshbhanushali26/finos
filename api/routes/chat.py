"""
FinOS — agent SSE route (api/routes/agent.py)

POST /agent/chat — streams agent response token by token via SSE

Flow:
    1. Authenticate user via Bearer token
    2. Get or create an in-memory Session for this user
    3. On first message, inject the system prompt
    4. Run agent.core.run() in asyncio.to_thread() (sync → async bridge)
    5. Stream the response word-by-word as SSE events
    6. Terminate stream with data: [DONE]

Session persistence:
    Sessions held in a module-level dict keyed by user_id.
    Intentional for v1 — single user, single process.
    Each session holds conversation history and DependencyState across requests.
"""

import asyncio
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from api.deps import get_current_user, get_db
from fastapi.concurrency import iterate_in_threadpool
from agent.orchestrator import run as orchestrator_run, run_stream as orchestrator_run_stream
from sqlmodel import Session as DBSession
from core.database import engine
from agent.session import Session as AgentSession
from core.models import User

from collections import OrderedDict
from threading import Lock
from api.rate_limit import chat_limiter

router = APIRouter(prefix="/agent", tags=["agent"])

_MAX_USER_LOCKS = 4096
_user_locks: OrderedDict[int, Lock] = OrderedDict()
_locks_guard = Lock()

def _get_user_lock(user_id: int) -> Lock:
    with _locks_guard:
        if user_id in _user_locks:
            _user_locks.move_to_end(user_id)
            return _user_locks[user_id]
        lock = Lock()
        _user_locks[user_id] = lock
        if len(_user_locks) > _MAX_USER_LOCKS:
            _user_locks.popitem(last=False)
        return lock


class ChatRequest(BaseModel):
    message: str


def _stream_chat_turn(user_id: int, username: str, message: str):
    """Sync generator with a per-user lock and thread-local DB session."""
    with _get_user_lock(user_id):
        with DBSession(engine) as db:
            session = AgentSession(user_id=user_id, username=username, db_session=db)
            if not session.history:
                session.add_system_prompt()
            else:
                from datetime import datetime
                today_str = datetime.now().strftime("%Y-%m-%d")
                if session.history[0].get("role") == "system" and today_str not in session.history[0].get("content", ""):
                    session.history.pop(0)
                    session.add_system_prompt()
                    session.history.insert(0, session.history.pop())
            yield from orchestrator_run_stream(message, session)


def _run_chat_turn(user_id: int, username: str, message: str) -> str:
    """Run one orchestrator turn using a thread-local DB session."""
    with DBSession(engine) as db:
        session = AgentSession(user_id=user_id, username=username, db_session=db)
        if not session.history:
            session.add_system_prompt()
        else:
            from datetime import datetime
            today_str = datetime.now().strftime("%Y-%m-%d")
            if session.history[0].get("role") == "system" and today_str not in session.history[0].get("content", ""):
                session.history.pop(0)
                session.add_system_prompt()
                session.history.insert(0, session.history.pop())
        return orchestrator_run(message, session)


@router.post("/clear")
def clear_chat_history(
    current_user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    """Clear persisted conversation history and pending action state."""
    session = AgentSession(user_id=current_user.id, username=current_user.username, db_session=db)
    session.clear_history()
    return {"detail": "Conversation history cleared."}


@router.post("/chat")
async def agent_chat(
    body: ChatRequest,
    current_user: User = Depends(get_current_user),
):
    """Stream agent response for a user message via SSE."""
    if not body.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    chat_limiter.check(f"chat:{current_user.id}")

    async def event_stream():
        try:
            gen = _stream_chat_turn(current_user.id, current_user.username, body.message)
            async for chunk in iterate_in_threadpool(gen):
                if chunk:
                    yield f"data: {chunk.replace(chr(10), '\\n')}\n\n"
            yield "data: [DONE]\n\n"
        except Exception:
            import logging
            logging.getLogger("finos.agent").exception("event_stream_error")
            yield "data: [ERROR] Something went wrong. Please try again.\n\n"
            yield "data: [DONE]\n\n"
        except Exception:
            import logging
            logging.getLogger("finos.agent").exception("event_stream_error")
            yield "data: [ERROR] Something went wrong. Please try again.\n\n"
            yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )