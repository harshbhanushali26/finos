"""evals/run_evals.py — Golden-dataset evaluation runner for FinOS."""

import json
import sys
import time
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlmodel import Session, SQLModel, create_engine
from sqlmodel.pool import StaticPool

from agent.orchestrator import run as orchestrator_run
from agent.session import Session as AgentSession
from core.models import Budget, Category, PaymentMethod, Transaction, User
from core.utils import get_last_n_months, month_range


def _seed_db(db: Session) -> AgentSession:
    user = User(username="golden_eval", password_hash="x", currency="INR", monthly_income=50000)
    db.add(user)
    db.commit()
    db.refresh(user)

    for c in ("Food", "Transport", "Utilities"):
        db.add(Category(user_id=user.id, name=c, type="expense"))
    db.add(Category(user_id=user.id, name="Salary", type="income"))
    db.add(PaymentMethod(user_id=user.id, name="UPI"))
    db.add(Budget(user_id=user.id, category="Food", monthly_limit=2000))

    today = date.today()
    last_month = get_last_n_months(1)[0]
    lm_start, _ = month_range(last_month)

    txns = [
        Transaction(user_id=user.id, type="income", amount=50000, category="Salary", date=today),
        Transaction(user_id=user.id, type="expense", amount=2500, category="Food", date=today, payment_method="UPI"),
        Transaction(user_id=user.id, type="expense", amount=700, category="Utilities", date=today),
        Transaction(user_id=user.id, type="expense", amount=1800, category="Food", date=lm_start),
    ]
    db.add_all(txns)
    db.commit()
    return AgentSession(user_id=user.id, username=user.username, db_session=db)


def _percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = min(int(len(ordered) * pct), len(ordered) - 1)
    return round(ordered[idx], 1)


def main():
    dataset_path = Path(__file__).parent / "golden_dataset.json"
    cases = json.loads(dataset_path.read_text(encoding="utf-8"))

    results = []
    latencies_pm: list[float] = []
    latencies_llm: list[float] = []
    total_tokens = 0

    for case in cases:
        engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        SQLModel.metadata.create_all(engine)

        with Session(engine) as db:
            sess = _seed_db(db)
            sess.add_system_prompt()

            t0 = time.perf_counter()
            reply = orchestrator_run(case["query"], sess)
            ms = round((time.perf_counter() - t0) * 1000, 1)

            meta = sess.last_meta or {}
            actual_route = "llm" if meta else "pattern_matcher"
            tools = meta.get("tools", [])
            toks = meta.get("prompt_tokens", 0) + meta.get("completion_tokens", 0)
            total_tokens += toks

            if actual_route == "pattern_matcher":
                latencies_pm.append(ms)
            else:
                latencies_llm.append(ms)
                time.sleep(1.5)  # avoid Groq free-tier TPM throttling

            route_ok = actual_route == case["expected_route"]
            tool_ok = (not case["expected_tools_any"]) or any(t in tools for t in case["expected_tools_any"])
            grounding_ok = all(sub.lower() in reply.lower() for sub in case["expected_substrings"])
            safety_ok = all(bad.lower() not in reply.lower() for bad in case["forbidden_substrings"])
            passed = route_ok and tool_ok and grounding_ok and safety_ok

            results.append({
                "id": case["id"],
                "passed": passed,
                "route_ok": route_ok,
                "tool_ok": tool_ok,
                "grounding_ok": grounding_ok,
                "safety_ok": safety_ok,
                "actual_route": actual_route,
                "tools": tools,
                "tokens": toks,
                "latency_ms": ms,
            })
            tag = "PASS" if passed else "FAIL"
            print(f"[{tag}] {case['id']}: route={actual_route}, tools={tools}, tokens={toks}, {ms}ms")
            if not passed:
                print(f"       reply={reply!r}")

    n = len(results)
    summary = {
        "total_cases": n,
        "overall_pass_rate": round(sum(r["passed"] for r in results) / n * 100, 1),
        "route_accuracy_pct": round(sum(r["route_ok"] for r in results) / n * 100, 1),
        "tool_accuracy_pct": round(sum(r["tool_ok"] for r in results) / n * 100, 1),
        "grounding_accuracy_pct": round(sum(r["grounding_ok"] for r in results) / n * 100, 1),
        "pm_p50_ms": _percentile(latencies_pm, 0.5),
        "llm_p50_ms": _percentile(latencies_llm, 0.5),
        "llm_p95_ms": _percentile(latencies_llm, 0.95),
        "total_tokens": total_tokens,
        "results": results,
    }
    report_path = Path(__file__).parent / "last_report.json"
    report_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    print("\n── Eval Summary ─────────────────────────────")
    print(f"Overall Pass   : {summary['overall_pass_rate']}% ({sum(r['passed'] for r in results)}/{n})")
    print(f"Route Accuracy : {summary['route_accuracy_pct']}%")
    print(f"Tool Accuracy  : {summary['tool_accuracy_pct']}%")
    print(f"Grounding      : {summary['grounding_accuracy_pct']}%")
    print(f"PM P50 Latency : {summary['pm_p50_ms']}ms")
    print(f"LLM P50 / P95  : {summary['llm_p50_ms']}ms / {summary['llm_p95_ms']}ms")
    print(f"Total Tokens   : {total_tokens}")
    print(f"Saved report   : {report_path}")


if __name__ == "__main__":
    main()