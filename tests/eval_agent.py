"""tests/eval_agent.py — Deterministic evaluation suite for FinOS routing & state machine."""

import pytest
from sqlmodel import Session, SQLModel, create_engine
from sqlmodel.pool import StaticPool

from agent.classifier import classify_intent
from agent.orchestrator import run as orchestrator_run
from agent.pattern_matcher import match as pm_match
from agent.session import Session as AgentSession
from core.models import Category, PaymentMethod, User


@pytest.fixture(name="agent_session")
def agent_session_fixture():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(engine)
    with Session(engine) as db:
        user = User(username="eval_user", password_hash="x", currency="INR")
        db.add(user)
        db.commit()
        db.refresh(user)
        for name in ("Food", "Transport", "Rent"):
            db.add(Category(user_id=user.id, name=name, type="expense"))
        db.add(Category(user_id=user.id, name="Salary", type="income"))
        db.add(PaymentMethod(user_id=user.id, name="UPI"))
        db.commit()
        yield AgentSession(user_id=user.id, username=user.username, db_session=db)


PATTERN_CASES = [
    ("balance", True),
    ("my balance", True),
    ("show this month", True),
    ("spent 250 on food", True),
    ("spent 450 on food via UPI", True),
    ("got 50000 salary", True),
    ("budget", True),
    ("categories", True),
    ("why am I overspending on food?", False),
    ("compare this month vs last month", False),
    ("spent 200 on food and also 100 on transport", False),
]


@pytest.mark.parametrize("query,expected_matched", PATTERN_CASES)
def test_pattern_matcher_routing(agent_session, query, expected_matched):
    res = pm_match(query, agent_session)
    assert res["matched"] is expected_matched


CLASSIFIER_CASES = [
    ("delete my last coffee expense", "delete"),
    ("change my rent to 15000", "update"),
    ("I paid 300 for lunch", "add"),
    ("am I over budget?", "budget"),
    ("set monthly income to 80000", "settings"),
    ("compare food vs transport this month", "analytics"),
    ("show my transactions for January", "view"),
    ("hello", "unknown"),
]


@pytest.mark.parametrize("query,expected_intent", CLASSIFIER_CASES)
def test_intent_classifier_accuracy(query, expected_intent):
    assert classify_intent(query) == expected_intent


def test_state_machine_blocks_unrelated_input_during_confirm(agent_session):
    agent_session.state.set_pending_direct({
        "action_type": "delete",
        "txn_id": 1,
        "description": "₹250 Food",
    })
    resp = orchestrator_run("what is my balance?", agent_session)
    assert "Reply yes to confirm or no to cancel" in resp
    assert agent_session.state.mode == "await_confirm"