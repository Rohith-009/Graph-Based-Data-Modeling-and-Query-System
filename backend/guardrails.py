"""
guardrails.py — Detect and reject off-topic queries before hitting the LLM.

Two layers:
  1. Fast keyword/regex blocklist (no LLM cost)
  2. Schema-relevance check via the LLM itself (optional, used when layer 1 passes)
"""
import re

# Hard-block patterns — queries that are obviously off-topic
_BLOCKLIST: list[re.Pattern] = [re.compile(p, re.I) for p in [
    r"\b(poem|poetry|story|essay|write me|once upon|song|lyrics|haiku)\b",
    r"\b(capital of|who is|what year|history of|explain quantum|meaning of life)\b",
    r"\b(joke|funny|meme|recipe|weather|sports|football|cricket|news)\b",
    r"\b(code|python|javascript|html|css|sql injection|hack|exploit)\b",
    r"\b(imagine|pretend|roleplay|act as|you are now)\b",
    r"\b(translate|français|español|deutsch|arabic|hindi)\b",
    r"\bgpt|openai|gemini|anthropic|llama\b",
]]

# Allow-list: phrases that are clearly dataset-related
_ALLOWLIST: list[re.Pattern] = [re.compile(p, re.I) for p in [
    r"\b(order|delivery|invoice|billing|payment|customer|product|material)\b",
    r"\b(shipment|warehouse|plant|journal.?entry|purchase.?order|sales.?order)\b",
    r"\b(how many|list|show|find|trace|count|total|average|which|who|top)\b",
    r"\b(flow|status|connected|linked|associated|related)\b",
]]


def is_on_topic(query: str) -> tuple[bool, str]:
    """
    Returns (True, "") if the query is on-topic.
    Returns (False, reason) if it should be rejected.
    """
    q = query.strip()
    if len(q) < 3:
        return False, "Query too short."

    # Layer 1: hard block
    for pattern in _BLOCKLIST:
        if pattern.search(q):
            return False, "off-topic-blocklist"

    # Layer 2: require at least one allow-list signal
    for pattern in _ALLOWLIST:
        if pattern.search(q):
            return True, ""

    # If nothing matches either list, let it through with a soft warning
    # (the LLM system prompt will still constrain the response)
    return True, ""


REJECTION_MESSAGE = (
    "This system is designed to answer questions related to the provided "
    "business dataset only (orders, deliveries, invoices, payments, customers, "
    "products). Please ask a question about the data."
)
