"""AgentLLM — main LLM loop for Finance Agent.

Handles Groq API calls, tool call dispatch, and multi-turn tool execution.
Supports multiple tool calls per turn with a max limit to prevent infinite loops.
"""

import os
import json
from tools import registry
from dotenv import load_dotenv
from groq import Groq, BadRequestError, RateLimitError, APITimeoutError, APIConnectionError, APIStatusError
from agent.classifier import classify_intent
from config import MODEL, MAX_TOOL_CALLS, DEBUG, MAX_HISTORY_MESSAGES, GROQ_TEMPERATURE, MAX_TOKENS

load_dotenv()

_client: Groq | None = None


def get_groq_client() -> Groq:
    """Lazy-initialize Groq client so imports and tests work without GROQ_API_KEY."""
    global _client
    if _client is None:
        api_key = os.getenv("GROQ_API_KEY")
        if not api_key:
            raise RuntimeError("GROQ_API_KEY is not set.")
        _client = Groq(api_key=api_key, timeout=30.0)
    return _client


def run(user_message: str, session) -> str:
    """Process a user message through the LLM loop.

    Sends message to Groq, handles tool calls, returns final response.

    Args:
        user_message: Raw message from user
        session:      Current Session instance

    Returns:
        Final natural language response string from LLM
    """

    # Trim tool result from history
    session.trim_old_tool_results()

    if session.message_count > MAX_HISTORY_MESSAGES:
        session.clear_history()

    session.add_message("user", user_message)

    # ── Phase B — classify intent, filter tools ────────────────────────────────
    intent = classify_intent(user_message)
    tools  = registry.get_tools_for_intent(intent)
    if DEBUG: print(f"[CL] intent: {intent} | tools: {len(tools)}/15")

    # fresh delete/update flow — clear stale step storage
    if intent in ("delete", "update"):
        session.state.reset_steps()

    tool_call_count = 0
    errors = []

    force_tool_name = None
    if intent == "delete":
        force_tool_name = "stage_delete"
    elif intent == "update":
        force_tool_name = "stage_update"

    tools_called: list[str] = []
    prompt_tokens = 0
    completion_tokens = 0

    try:
        while tool_call_count < MAX_TOOL_CALLS:

            try:
                if tool_call_count > 0:
                    choice = "none"
                elif force_tool_name:
                    choice = {"type": "function", "function": {"name": force_tool_name}}
                else:
                    choice = "auto"

                client = get_groq_client()
                response = client.chat.completions.create(
                    model=MODEL,
                    messages=session.get_history(),
                    tools=tools,
                    tool_choice=choice,
                    parallel_tool_calls=False,
                    temperature=GROQ_TEMPERATURE,
                    max_tokens=MAX_TOKENS,
                )
                if getattr(response, "usage", None):
                    prompt_tokens += response.usage.prompt_tokens or 0
                    completion_tokens += response.usage.completion_tokens or 0
            except RuntimeError:
                return "AI assistant is not configured (missing GROQ_API_KEY)."
            except (RateLimitError, APITimeoutError, APIConnectionError):
                return "The AI service is temporarily busy or unreachable — please try again in a moment."
            except APIStatusError:
                return "The AI service returned an unexpected error — please try again."

            message = response.choices[0].message

            # no tool call — LLM gave final response
            if not message.tool_calls:
                final_response = message.content or "I couldn't generate a response."
                session.add_message("assistant", final_response)

                # auto-clear after response — never during active delete/update flow
                if session.message_count > MAX_HISTORY_MESSAGES and session.state.mode == "idle":
                    session.clear_history()
                    session.add_system_prompt()

                return final_response

            # append assistant message with tool calls to history
            session.add_assistant_message(message)

            # handle all tool calls in this turn
            for tool_call in message.tool_calls:
                tool_name = tool_call.function.name
                tool_call_count += 1
                tools_called.append(tool_name)

                try:
                    args = json.loads(tool_call.function.arguments)
                    result = registry.execute(tool_name, args, session)
                except Exception as e:
                    result = f"Tool {tool_name} failed: {str(e)}"
                    errors.append(f"{tool_name}: {str(e)}")

                session.add_tool_result(tool_call.id, tool_call.function.name, result)

                # stage_delete/stage_update produce an exact numbered list that
                # must reach the user byte-for-byte — a second LLM call would
                # paraphrase it and can drop/garble numbering. Return raw.
                if tool_name in ("stage_delete", "stage_update") and not result.startswith("Error"):
                    session.add_message("assistant", result)
                    return result

            # max tool calls reached — force final response
            if tool_call_count >= MAX_TOOL_CALLS:
                try:
                    response = client.chat.completions.create(
                        model=MODEL,
                        messages=session.get_history(),
                        tools=registry.get_schemas(),
                        temperature=GROQ_TEMPERATURE, 
                        max_tokens=MAX_TOKENS,
                        tool_choice="none"
                    )
                    if getattr(response, "usage", None):
                        prompt_tokens += response.usage.prompt_tokens or 0
                        completion_tokens += response.usage.completion_tokens or 0
                    final_response = response.choices[0].message.content or "Done."
                except Exception:
                    final_response = "I've completed the operations but couldn't generate a summary."

                session.add_message("assistant", final_response)

                # auto-clear after response — never during active delete/update flow
                if session.message_count > MAX_HISTORY_MESSAGES and session.state.mode == "idle":
                    session.clear_history()
                    session.add_system_prompt()

                return final_response
        return "Something went wrong — please try again"

    finally:
        session.last_meta = {
            "intent": intent,
            "tools": tools_called,
            "prompt_tokens": prompt_tokens,
            "completion_tokens": completion_tokens,
        }


def run_stream(user_message: str, session):
    """Generator yielding text chunks; streams the final LLM turn token-by-token."""
    session.trim_old_tool_results()
    if session.message_count > MAX_HISTORY_MESSAGES:
        session.clear_history()

    session.add_message("user", user_message)
    intent = classify_intent(user_message)
    tools = registry.get_tools_for_intent(intent)

    if intent in ("delete", "update"):
        session.state.reset_steps()

    tools_called: list[str] = []
    prompt_tokens = 0
    completion_tokens = 0
    tool_call_count = 0

    try:
        client = get_groq_client()

        while tool_call_count < MAX_TOOL_CALLS:
            if tool_call_count == 0:
                response = client.chat.completions.create(
                    model=MODEL,
                    messages=session.get_history(),
                    tools=tools,
                    tool_choice="auto",
                    parallel_tool_calls=False,
                    temperature=GROQ_TEMPERATURE,
                    max_tokens=MAX_TOKENS,
                )
                if getattr(response, "usage", None):
                    prompt_tokens += response.usage.prompt_tokens or 0
                    completion_tokens += response.usage.completion_tokens or 0

                message = response.choices[0].message
                if not message.tool_calls:
                    text = message.content or "I couldn't generate a response."
                    session.add_message("assistant", text)
                    yield text
                    return

                session.add_assistant_message(message)
                for tc in message.tool_calls:
                    tool_call_count += 1
                    tools_called.append(tc.function.name)
                    try:
                        args = json.loads(tc.function.arguments)
                        result = registry.execute(tc.function.name, args, session)
                    except Exception as e:
                        result = f"Tool {tc.function.name} failed: {e}"
                    session.add_tool_result(tc.id, tc.function.name, result)

                    if tc.function.name in ("stage_delete", "stage_update") and not result.startswith("Error"):
                        session.add_message("assistant", result)
                        yield result
                        return
            else:
                stream = client.chat.completions.create(
                    model=MODEL,
                    messages=session.get_history(),
                    tools=tools,
                    tool_choice="none",
                    temperature=GROQ_TEMPERATURE,
                    max_tokens=MAX_TOKENS,
                    stream=True,
                )
                chunks: list[str] = []
                for event in stream:
                    if getattr(event, "usage", None):
                        prompt_tokens += event.usage.prompt_tokens or 0
                        completion_tokens += event.usage.completion_tokens or 0
                    delta = event.choices[0].delta.content if event.choices else None
                    if delta:
                        chunks.append(delta)
                        yield delta

                full_text = "".join(chunks) or "Done."
                session.add_message("assistant", full_text)
                return

    except RuntimeError:
        yield "AI assistant is not configured (missing GROQ_API_KEY)."
    except (RateLimitError, APITimeoutError, APIConnectionError):
        yield "The AI service is temporarily busy or unreachable — please try again in a moment."
    except APIStatusError:
        yield "The AI service returned an unexpected error — please try again."
    except BadRequestError as e:
        yield f"Request failed: {e}"
    finally:
        session.last_meta = {
            "intent": intent,
            "tools": tools_called,
            "prompt_tokens": prompt_tokens,
            "completion_tokens": completion_tokens,
        }
        