"""tests/eval_llm_live.py — Manual live-Groq eval measuring tool selection, tokens, and latency."""

import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import time
from sqlmodel import Session, SQLModel, create_engine
from sqlmodel.pool import StaticPool

from agent.orchestrator import run as orchestrator_run
from agent.session import Session as AgentSession
from core.models import Category, Transaction, User
from datetime import date


EVAL_CASES = [
    # (query, expected_route, expected_tool_or_None)
    ("balance", "pattern_matcher", None),
    ("spent 250 on food", "pattern_matcher", None),
    ("what are my top expense categories this month?", "llm", "get_top_categories"),
    ("compare my spending this month vs last month?", "llm", "get_monthly_summary"),
    ("am I over budget this month?", "llm", "check_overspend"),
    ("suggest budgets based on my history", "llm", "suggest_budget"),
]


def main():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SQLModel.metadata.create_all(engine)

    with Session(engine) as db:
        user = User(username="live_eval", password_hash="x", currency="INR")
        db.add(user)
        db.commit()
        db.refresh(user)
        for c in ("Food", "Transport", "Utilities"):
            db.add(Category(user_id=user.id, name=c, type="expense"))
        db.add(Transaction(user_id=user.id, type="expense", amount=500, category="Food", date=date.today()))
        db.add(Transaction(user_id=user.id, type="expense", amount=200, category="Transport", date=date.today()))
        db.commit()

        sess = AgentSession(user_id=user.id, username=user.username, db_session=db)
        sess.add_system_prompt()

        passed = 0
        total_tokens = 0
        total_ms = 0.0

        for query, exp_route, exp_tool in EVAL_CASES:
            sess.clear_history()
            sess.add_system_prompt()
            t0 = time.perf_counter()
            reply = orchestrator_run(query, sess)
            ms = (time.perf_counter() - t0) * 1000
            total_ms += ms

            meta = sess.last_meta or {}
            actual_route = "llm" if meta else "pattern_matcher"
            tools = meta.get("tools", [])
            toks = meta.get("prompt_tokens", 0) + meta.get("completion_tokens", 0)
            total_tokens += toks

            ok = (actual_route == exp_route) and (exp_tool is None or exp_tool in tools)
            passed += int(ok)
            status = "PASS" if ok else "FAIL"
            print(f"[{status}] {query!r} -> route={actual_route}, tools={tools}, tokens={toks}, {ms:.0f}ms")
            if not ok:
                print(f"       reply={reply!r}")

        print(f"\nScore: {passed}/{len(EVAL_CASES)} | Total tokens: {total_tokens} | Avg latency: {total_ms/len(EVAL_CASES):.0f}ms")


if __name__ == "__main__":
    main()