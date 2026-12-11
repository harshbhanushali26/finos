"""Classifier
Classifies user intent before LLM call so only relevant tool schemas are sent.

Returns one of: delete, settings, update, add, budget, analytics, view, unknown
Priority order matters — more specific intents checked before generic ones.
"""
import re

DELETE_KEYWORDS    = {"delete", "remove", "cancel"}
UPDATE_KEYWORDS    = {"update", "change", "edit", "fix", "correct", "modify"}
ADD_KEYWORDS       = {"add", "spent", "paid", "pay", "bought", "buy",
                        "got", "received", "earned", "credited"}
BUDGET_KEYWORDS    = {"budget", "budgets", "overspend", "overspending", "limit", "afford"}
SETTINGS_KEYWORDS  = {"config", "preference", "currency", "set income", "monthly income"}
ANALYTICS_KEYWORDS = {"top", "breakdown", "compare", "pattern", "trend",
                        "analysis", "most", "least", "highest", "lowest"}
VIEW_KEYWORDS      = {"show", "view", "list", "display", "transactions",
                        "summary", "how much", "this month", "last month"}
QUESTION_PREFIXES = ("how ", "what ", "why ", "when ", "where ", "which ", "did i ", "do i ", "am i ", "can i ")

def classify_intent(message: str) -> str:
    """Classify user message into one of 8 intent categories."""
    normalized = message.lower().strip()
    words = set(re.sub(r"[^\w\s]", "", normalized).split())
    is_question = "?" in normalized or normalized.startswith(QUESTION_PREFIXES)

    if (words & DELETE_KEYWORDS) and not is_question:
        return "delete"

    if any(phrase in normalized for phrase in SETTINGS_KEYWORDS):
        return "settings"

    if (words & UPDATE_KEYWORDS) and not is_question:
        return "update"

    if (words & ADD_KEYWORDS) and not is_question:
        return "add"

    if words & BUDGET_KEYWORDS:
        return "budget"

    if words & ANALYTICS_KEYWORDS:
        return "analytics"

    if any(phrase in normalized for phrase in VIEW_KEYWORDS) or (is_question and (words & ADD_KEYWORDS)):
        return "view"

    return "unknown"