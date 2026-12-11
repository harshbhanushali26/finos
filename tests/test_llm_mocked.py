"""tests/test_llm_mocked.py — Unit tests for agent/llm.py, orchestrator persistence, and streaming."""

from types import SimpleNamespace
from unittest.mock import MagicMock
import pytest
from groq import RateLimitError
from sqlmodel import Session, SQLModel, create_engine
from sqlmodel.pool import StaticPool

from agent import llm as agent_llm
from agent.orchestrator import run as orchestrator_run, run_stream as orchestrator_run_stream
from agent.session import Session as AgentSession
from core.models import Category, User


@pytest.fixture(name="db")
def db_fixture():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


@pytest.fixture(name="user")
def user_fixture(db: Session) -> User:
    user = User(username="llm_tester", password_hash="x", currency="INR")
    db.add(user)
    db.commit()
    db.refresh(user)
    db.add(Category(user_id=user.id, name="Food", type="expense"))
    db.commit()
    return user


def _make_response(content: str | None = None, tool_calls=None, prompt_tokens=10, completion_tokens=5):
    msg = SimpleNamespace(content=content, tool_calls=tool_calls)
    usage = SimpleNamespace(prompt_tokens=prompt_tokens, completion_tokens=completion_tokens)
    return SimpleNamespace(choices=[SimpleNamespace(message=msg)], usage=usage)


def _make_tool_call(tc_id: str, name: str, arguments: str):
    return SimpleNamespace(id=tc_id, type="function", function=SimpleNamespace(name=name, arguments=arguments))


def test_llm_direct_response_and_session_persistence(db: Session, user: User, monkeypatch):
    mock_client = MagicMock()
    mock_client.chat.completions.create.return_value = _make_response(content="You spent ₹0 so far.")
    monkeypatch.setattr(agent_llm, "get_groq_client", lambda: mock_client)

    s1 = AgentSession(user_id=user.id, username=user.username, db_session=db)
    s1.add_system_prompt()
    reply = orchestrator_run("how am I doing financially?", s1)
    assert "₹0" in reply

    # New Session instance loads persisted history from AgentSessionRecord
    s2 = AgentSession(user_id=user.id, username=user.username, db_session=db)
    assert any(m.get("content") == "how am I doing financially?" for m in s2.history)
    assert any(m.get("content") == "You spent ₹0 so far." for m in s2.history)


def test_llm_tool_call_executes_and_summarizes(db: Session, user: User, monkeypatch):
    tc = _make_tool_call(
        "tc_1",
        "add_transaction",
        '{"type":"expense","amount":120,"category":"Food","date":"2026-12-10"}',
    )
    mock_client = MagicMock()
    mock_client.chat.completions.create.side_effect = [
        _make_response(content="", tool_calls=[tc]),
        _make_response(content="Logged ₹120 for Food."),
    ]
    monkeypatch.setattr(agent_llm, "get_groq_client", lambda: mock_client)

    s = AgentSession(user_id=user.id, username=user.username, db_session=db)
    s.add_system_prompt()
    reply = orchestrator_run("please log my coffee of 120 today", s)

    assert "Logged ₹120 for Food." in reply
    assert s.last_meta["tools"] == ["add_transaction"]
    assert s.last_meta["prompt_tokens"] == 20


def test_llm_rate_limit_fallback(db: Session, user: User, monkeypatch):
    mock_client = MagicMock()
    mock_client.chat.completions.create.side_effect = RateLimitError(
        "rate limit", response=MagicMock(), body=None
    )
    monkeypatch.setattr(agent_llm, "get_groq_client", lambda: mock_client)

    s = AgentSession(user_id=user.id, username=user.username, db_session=db)
    reply = orchestrator_run("summarize my finances", s)
    assert "temporarily busy" in reply


def test_llm_run_stream_yields_chunks(db: Session, user: User, monkeypatch):
    tc = _make_tool_call(
        "tc_2",
        "get_monthly_summary",
        '{"month":"2026-12"}',
    )
    mock_client = MagicMock()
    mock_client.chat.completions.create.side_effect = [
        _make_response(content="", tool_calls=[tc]),
        _make_response(content="Total is ₹0."),
    ]
    monkeypatch.setattr(agent_llm, "get_groq_client", lambda: mock_client)

    s = AgentSession(user_id=user.id, username=user.username, db_session=db)
    chunks = list(orchestrator_run_stream("compare december vs november spending?", s))
    assert "".join(chunks) == "Total is ₹0."