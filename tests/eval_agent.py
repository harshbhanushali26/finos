"""tests/eval_agent.py — Deterministic evaluation suite for FinOS routing, classifier, and state machine."""

import pytest
from sqlmodel import Session, SQLModel, create_engine
from sqlmodel.pool import StaticPool

from agent.classifier import classify_intent
from agent.orchestrator import run as orchestrator_run
from agent.pattern_matcher import match as pm_match
from agent.session import Session as AgentSession
from core.models import Category, PaymentMethod, User


def _build_session(db: Session) -> AgentSession:
    user = User(username="eval_user", password_hash="x", currency="INR")
    db.add(user)
    db.commit()
    db.refresh(user)
    for name in ("Food", "Transport", "Rent", "Utilities", "Shopping"):
        db.add(Category(user_id=user.id, name=name, type="expense"))
    db.add(Category(user_id=user.id, name="Salary", type="income"))
    for pm in ("UPI", "Cash", "Card"):
        db.add(PaymentMethod(user_id=user.id, name=pm))
    db.commit()
    return AgentSession(user_id=user.id, username=user.username, db_session=db)


@pytest.fixture(name="agent_session")
def agent_session_fixture():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SQLModel.metadata.create_all(engine)
    with Session(engine) as db:
        yield _build_session(db)


# 32 realistic queries: 16 simple commands (Pattern Matcher) + 16 complex/ambiguous (LLM)
PATTERN_CASES = [
    # Should hit Pattern Matcher (True)
    ("balance", True),
    ("my balance", True),
    ("how much left", True),
    ("show this month", True),
    ("show last month", True),
    ("transactions today", True),
    ("view yesterday", True),
    ("spent 250 on food", True),
    ("add 120 transport", True),
    ("spent 450 on food via UPI", True),
    ("paid 1.5k for utilities", True),
    ("got 50000 salary", True),
    ("budget", True),
    ("my budget", True),
    ("categories", True),
    ("insights", True),
    # Should fall through to LLM (False)
    ("why am I overspending on food?", False),
    ("compare this month vs last month", False),
    ("what is my biggest expense this year?", False),
    ("spent 200 on food and also 100 on transport", False),
    ("delete my last food expense", False),
    ("update my rent to 15000", False),
    ("how do I cancel a recurring payment?", False),
    ("did I pay for food yesterday?", False),
    ("suggest a budget for me", False),
    ("set food budget to 5000", False),
    ("show top 3 categories", False),
    ("add 200 food last monday", False),
    ("show my food transactions this month", False),
    ("compare food vs transport in november", False),
    ("am I saving enough?", False),
    ("hello", False),
]


@pytest.mark.parametrize("query,expected_matched", PATTERN_CASES)
def test_pattern_matcher_routing(agent_session, query, expected_matched):
    res = pm_match(query, agent_session)
    assert res["matched"] is expected_matched


# 20 intent classifier cases (including adversarial phrasings)
CLASSIFIER_CASES = [
    ("delete my last coffee expense", "delete"),
    ("remove the 250 food entry", "delete"),
    ("change my rent to 15000", "update"),
    ("fix yesterday transport amount to 300", "update"),
    ("I paid 300 for lunch", "add"),
    ("spent 500 on shopping", "add"),
    ("am I over budget?", "budget"),
    ("set food budget limit to 4000", "budget"),
    ("set monthly income to 80000", "settings"),
    ("show my config", "settings"),
    ("compare food vs transport this month", "analytics"),
    ("top spending categories", "analytics"),
    ("show my transactions for January", "view"),
    ("how much did I spend this month?", "view"),
    ("did I pay for food yesterday?", "view"),      # adversarial: has "pay" + question
    ("how do I cancel a subscription?", "unknown"),   # adversarial: has "cancel" + question
    ("what is my monthly income?", "settings"),
    ("hello", "unknown"),
    ("thanks", "unknown"),
    ("can you help me save more?", "unknown"),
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


if __name__ == "__main__":
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SQLModel.metadata.create_all(engine)
    with Session(engine) as db:
        sess = _build_session(db)
        pm_results = [(pm_match(q, sess)["matched"], exp) for q, exp in PATTERN_CASES]
        pm_hits = sum(1 for got, _ in pm_results if got)
        pm_correct = sum(1 for got, exp in pm_results if got is exp)
        clf_correct = sum(1 for q, exp in CLASSIFIER_CASES if classify_intent(q) == exp)

    print(f"Pattern Matcher Hit Rate : {pm_hits}/{len(PATTERN_CASES)} ({pm_hits/len(PATTERN_CASES)*100:.1f}%)")
    print(f"Pattern Matcher Accuracy : {pm_correct}/{len(PATTERN_CASES)} ({pm_correct/len(PATTERN_CASES)*100:.1f}%)")
    print(f"Classifier Accuracy      : {clf_correct}/{len(CLASSIFIER_CASES)} ({clf_correct/len(CLASSIFIER_CASES)*100:.1f}%)")