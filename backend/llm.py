"""
llm.py — LLM orchestration for Text-to-SQL and answer summarization.

Uses Google Gemini Flash (free tier) by default.
Set GEMINI_API_KEY in .env  (or swap provider below).

Flow:
  user question
    → [guardrails]
    → generate SQL  (LLM call 1)
    → execute SQL   (SQLite)
    → summarize     (LLM call 2)
    → answer
"""
import os, json, re, httpx
from pathlib import Path
from db import get_schema, run_query


def _load_env_file() -> dict:
    env_path = Path(__file__).parent / ".env"
    result = {}
    if not env_path.exists():
        print(f"[llm] WARNING: .env not found at {env_path}")
        return result
    for line in env_path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, val = line.partition("=")
        result[key.strip()] = val.strip().strip('"').strip("'")
    print(f"[llm] Loaded .env: keys={list(result.keys())}")
    return result


_env = _load_env_file()

def _get_key(name):
    return os.environ.get(name, "").strip() or _env.get(name, "").strip()

GEMINI_API_KEY = _get_key("GEMINI_API_KEY")
GROQ_API_KEY   = _get_key("GROQ_API_KEY")

print(f"[llm] GEMINI_API_KEY set: {bool(GEMINI_API_KEY)}, GROQ_API_KEY set: {bool(GROQ_API_KEY)}")

# ── Provider selection ─────────────────────────────────────────────────────────

def _call_gemini(system: str, user: str) -> str:
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.0-flash:generateContent?key={GEMINI_API_KEY}"
    )
    payload = {
        "system_instruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": user}]}],
        "generationConfig": {"temperature": 0.1, "maxOutputTokens": 1024},
    }
    r = httpx.post(url, json=payload, timeout=30)
    r.raise_for_status()
    return r.json()["candidates"][0]["content"]["parts"][0]["text"]


def _call_groq(system: str, user: str) -> str:
    url = "https://api.groq.com/openai/v1/chat/completions"
    headers = {"Authorization": f"Bearer {GROQ_API_KEY}", "Content-Type": "application/json"}
    payload = {
        "model": "llama-3.3-70b-versatile",
        "messages": [
            {"role": "system", "content": system},
            {"role": "user",   "content": user},
        ],
        "temperature": 0.1,
        "max_tokens": 1024,
    }
    r = httpx.post(url, json=payload, headers=headers, timeout=30)
    r.raise_for_status()
    return r.json()["choices"][0]["message"]["content"]


def _llm(system: str, user: str) -> str:
    if GEMINI_API_KEY:
        return _call_gemini(system, user)
    if GROQ_API_KEY:
        return _call_groq(system, user)
    raise ValueError("No LLM API key configured. Set GEMINI_API_KEY or GROQ_API_KEY in .env")


# ── SQL generation ─────────────────────────────────────────────────────────────

_SQL_SYSTEM = """You are a SQLite expert working with a business dataset.
Your ONLY job is to generate a single valid SQLite SELECT query that answers the user's question.

Rules:
- Output ONLY the SQL query. No explanation, no markdown, no code fences.
- Use only the tables and columns listed in the schema below.
- If the question cannot be answered from the schema, output exactly: CANNOT_ANSWER
- Never use DROP, DELETE, INSERT, UPDATE, CREATE, or any DDL/DML.
- Limit results to 50 rows unless the user asks for more.
- Use LOWER() for case-insensitive comparisons.
- For "trace flow" questions, use JOINs across related tables.
- For "broken flow" questions, use LEFT JOINs and IS NULL checks.

Schema:
{schema}
"""

_SQL_USER = "Question: {question}"


def generate_sql(question: str, schema: str) -> str:
    system = _SQL_SYSTEM.format(schema=schema)
    user   = _SQL_USER.format(question=question)
    raw = _llm(system, user).strip()
    # Strip accidental markdown fences
    raw = re.sub(r"^```[\w]*\n?", "", raw, flags=re.M)
    raw = re.sub(r"\n?```$", "", raw, flags=re.M)
    return raw.strip()


# ── Answer summarization ───────────────────────────────────────────────────────

_SUMMARY_SYSTEM = """You are a helpful data analyst. You receive:
1. A user question about a business dataset
2. A SQL query that was used to fetch data
3. The query results (as JSON)

Your job is to answer the user's question in clear, concise natural language.

Rules:
- Be factual. Only use information present in the query results.
- If results are empty, say "No matching records were found."
- Format numbers with commas. Round decimals to 2 places.
- For lists, use bullet points (max 10 items; say "and N more" if truncated).
- For "trace flow" answers, describe the chain step by step.
- Do NOT fabricate data that is not in the results.
- Keep the answer under 200 words unless detail is necessary.
- You are restricted to this dataset. Never answer general knowledge questions.
"""

_SUMMARY_USER = """Question: {question}

SQL used:
{sql}

Results ({n} rows):
{results}
"""


def summarize(question: str, sql: str, rows: list[dict]) -> str:
    truncated = rows[:20]
    results_str = json.dumps(truncated, indent=2, default=str)
    user = _SUMMARY_USER.format(
        question=question,
        sql=sql,
        n=len(rows),
        results=results_str,
    )
    return _llm(_SUMMARY_SYSTEM, user).strip()


# ── Main entry point ───────────────────────────────────────────────────────────

def answer_question(question: str) -> dict:
    """
    Full pipeline: question → SQL → execute → summarize → return.
    Returns {answer, sql, rows, error}.
    """
    schema = get_schema()

    try:
        sql = generate_sql(question, schema)
    except Exception as e:
        return {"answer": f"LLM error generating SQL: {e}", "sql": "", "rows": [], "error": str(e)}

    if sql == "CANNOT_ANSWER":
        return {
            "answer": "This system is designed to answer questions related to the provided dataset only.",
            "sql": "",
            "rows": [],
            "error": None,
        }

    # Safety: block any non-SELECT
    if not re.match(r"^\s*SELECT\b", sql, re.I):
        return {
            "answer": "Generated query was not a SELECT statement and was blocked for safety.",
            "sql": sql,
            "rows": [],
            "error": "non-select",
        }

    try:
        rows = run_query(sql)
    except Exception as e:
        return {"answer": f"SQL execution error: {e}", "sql": sql, "rows": [], "error": str(e)}

    try:
        answer = summarize(question, sql, rows)
    except Exception as e:
        # Fallback: return raw data if summarization fails
        answer = f"Query returned {len(rows)} rows. (Summarization failed: {e})"

    return {"answer": answer, "sql": sql, "rows": rows[:50], "error": None}
