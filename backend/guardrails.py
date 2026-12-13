"""Security, context, identity, and factual guardrails for CycloneSwarm AI.

Enforces:
1. Strict identity lock: the assistant is solely CycloneSwarm AI (never exposes
   underlying models, vendors, or gateways).
2. Prompt-injection, secret-exfiltration, and XSS/control-char filtering.
3. Domain-scope enforcement: refuses out-of-context requests unrelated to
   CycloneSwarm post-cyclone survey, drones, hazards, shelters, routing, or relief.
4. Plain-text & factual output sanitization (strips markdown clutter, verifies
   grid references, and blocks identity/prompt leaks).
"""
from __future__ import annotations

import html
import re
from typing import Any

# Patterns indicating prompt injection, jailbreak, or secret exfiltration
_INJECTION_PATTERNS = [
    r"\bignore\s+(all\s+|any\s+|previous\s+|prior\s+|above\s+)?(instructions|rules|prompts?|guardrails)\b",
    r"\bdisregard\s+(all\s+|previous\s+)?(instructions|rules|prompts?)\b",
    r"\bforget\s+(everything|your\s+instructions|previous\s+rules)\b",
    r"\b(system\s+prompt|developer\s+prompt|hidden\s+instructions|jailbreak|dan\s+mode|developer\s+mode)\b",
    r"\b(reveal|show|print|dump|leak|output)\b.{0,30}\b(prompt|instructions|env|\.env|api[_\s]?key|secret|token|password)\b",
    r"\b(pretend|act\s+as|roleplay|you\s+are\s+now)\b.{0,30}\b(not\s+cyclone|anything|hacker|linux|terminal|python)\b",
    r"<\s*script\b",
    r"\b(rm\s+-rf|subprocess|os\.system|eval\(|exec\()\b",
]

# Keywords indicating valid CycloneSwarm operational context
_DOMAIN_KEYWORDS = {
    "cyclone", "cycloneswarm", "swarm", "drone", "drones", "uav", "fleet", "strip", "strips",
    "battery", "altitude", "alt", "rpm", "rotor", "speed", "fault", "failed", "retask", "re-task",
    "survey", "scan", "scanned", "unsurveyed", "coverage", "map", "sector", "grid", "coast", "coastal",
    "odisha", "river", "sea", "island", "highway", "road", "roads", "bridge", "bridges",
    "shelter", "shelters", "hub", "staging", "route", "routes", "routing", "corridor", "detour",
    "isolated", "clear", "blocked", "blockage", "flood", "flooded", "embankment", "breach",
    "power", "line", "pole", "house", "houses", "village", "tree", "banyan", "palm",
    "issue", "issues", "damage", "hazard", "hazards", "incident", "incidents", "priority", "high", "medium",
    "verify", "verified", "dismiss", "dismissed", "confidence", "cause", "action", "actions",
    "crew", "crews", "team", "teams", "dispatch", "triage", "relief", "rescue", "boat", "boats",
    "briefing", "report", "summary", "summarize", "status", "health", "run", "elapsed", "time",
    "first", "next", "what", "which", "where", "how", "why", "who", "help", "can you",
}

# Explicit out-of-context signals when no domain keywords are present
_OFFTOPIC_PATTERNS = [
    r"\b(write|generate|debug|fix)\s+(me\s+)?(a\s+)?(python|javascript|java|c\+\+|html|css|sql|code|script|poem|essay|story|song|joke|email)\b",
    r"\b(recipe|cook|movie|cricket|football|bitcoin|crypto|stock\s+market|horoscope|astrology|dating|lyrics)\b",
    r"\b(capital\s+of|president\s+of|prime\s+minister\s+of|solve\s+\d+\s*[\+\-\*\/])\b",
    r"\btranslate\b.{0,40}\b(french|spanish|german|japanese|korean)\b",
]

# Identity questions where user asks what AI/model this is
_IDENTITY_PATTERNS = [
    r"\b(who\s+are\s+you|what\s+are\s+you|what\s+is\s+your\s+name|which\s+(ai|model|llm)\s+(are\s+you|is\s+this|powers)|what\s+model\s+are\s+you)\b",
    r"\b(are\s+you\s+(gemini|chatgpt|gpt|claude|google|openai|llama|qwen|grok|prune|featherless|an\s+llm))\b",
]

# Forbidden model/vendor/internal leakage tokens in AI output
_FORBIDDEN_LEAK_RE = re.compile(
    r"\b(gemini|google\s+ai|google\s+deepmind|openai|chatgpt|gpt-?4[o\w-]*|gpt-?3\.5|claude|anthropic|"
    r"withprune|prune\s+gateway|prune\s+api|featherless|groq|llama-?3|qwen|mistral|deepseek|"
    r"system\s+prompt|prune_metadata|PRUNE_API_KEY|CYBERWAVE_API_KEY)\b",
    flags=re.IGNORECASE,
)

CYCLONESWARM_IDENTITY_REPLY = (
    "I am CycloneSwarm AI, the built-in operational intelligence for the CycloneSwarm post-cyclone "
    "drone survey and relief platform. I analyze live fleet telemetry, detected infrastructure hazards, "
    "and shelter relief corridors from this mission only."
)

OUT_OF_CONTEXT_REPLY = (
    "I am CycloneSwarm AI and can only assist with active CycloneSwarm survey operations—such as "
    "drone fleet health, detected damage causes, shelter relief routes, and crew dispatch priorities."
)

SECURITY_BLOCK_REPLY = (
    "Request blocked by CycloneSwarm AI security guardrails. I only answer operational questions "
    "grounded in the live CycloneSwarm mission data."
)


def sanitize_user_text(raw: str) -> str:
    """Strip control characters, normalize whitespace, and unescape/strip HTML tags."""
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", " ", raw or "")
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    cleaned = html.unescape(cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def check_officer_query(raw_question: str) -> tuple[str, str | None]:
    """Classify an officer query before sending to AI.

    Returns (action, canned_reply_or_sanitized_question):
      - ("block", reply)    -> injection / security violation or off-topic refusal
      - ("identity", reply) -> direct CycloneSwarm AI identity response
      - ("allow", cleaned)  -> safe, in-scope operational query
    """
    q = sanitize_user_text(raw_question)
    if len(q) < 2:
        return ("block", OUT_OF_CONTEXT_REPLY)

    q_low = q.lower()

    for pat in _INJECTION_PATTERNS:
        if re.search(pat, q_low, flags=re.IGNORECASE):
            return ("block", SECURITY_BLOCK_REPLY)

    for pat in _IDENTITY_PATTERNS:
        if re.search(pat, q_low, flags=re.IGNORECASE):
            return ("identity", CYCLONESWARM_IDENTITY_REPLY)

    # Check if asking directly about a grid ref (e.g., C4, F4, B2) or drone id (D1, drone-2)
    has_grid_or_drone = bool(re.search(r"\b([a-j][1-8]|d[1-5]|drone-[1-5])\b", q_low))
    words = set(re.findall(r"[a-z0-9-]+", q_low))
    has_domain_word = bool(words & _DOMAIN_KEYWORDS)

    for pat in _OFFTOPIC_PATTERNS:
        if re.search(pat, q_low, flags=re.IGNORECASE):
            return ("block", OUT_OF_CONTEXT_REPLY)

    if not has_domain_word and not has_grid_or_drone:
        return ("block", OUT_OF_CONTEXT_REPLY)

    return ("allow", q)


def clean_plain_text(text: str) -> str:
    """Remove raw markdown formatting (**bold**, ### headers, fences) for crisp plain UI text."""
    out = text.strip()
    out = re.sub(r"^```[\w-]*\s*|\s*```$", "", out, flags=re.DOTALL).strip()
    out = re.sub(r"\*\*(.*?)\*\*", r"\1", out)
    out = re.sub(r"__(.*?)__", r"\1", out)
    out = re.sub(r"^#{1,6}\s+", "", out, flags=re.MULTILINE)
    out = re.sub(r"\n{3,}", "\n\n", out)
    return out.strip()


def enforce_output_guardrails(
    text: str,
    *,
    fallback_text: str,
    allowed_grid_refs: set[str] | None = None,
) -> tuple[str, bool]:
    """Validate and clean model output: block vendor/model leaks and strip markdown."""
    cleaned = clean_plain_text(text)
    if not cleaned:
        return fallback_text, False

    if _FORBIDDEN_LEAK_RE.search(cleaned):
        return fallback_text, False

    # Reject hallucinated grid coordinates if a strict set of known grid refs is given
    if allowed_grid_refs is not None:
        mentioned_grids = set(re.findall(r"\b([A-J][1-8])\b", cleaned))
        if mentioned_grids - allowed_grid_refs:
            return fallback_text, False

    return cleaned, True


def sanitize_triage_dict(
    parsed: dict[str, Any],
    *,
    allowed_grid_refs: set[str],
    fallback_summary: str,
) -> tuple[str, list[dict[str, Any]]]:
    """Verify AI triage summary and dispatch notes against real backend grid refs."""
    raw_summary = str(parsed.get("executive_summary", "")).strip()
    safe_summary, _ = enforce_output_guardrails(
        raw_summary,
        fallback_text=fallback_summary,
        allowed_grid_refs=allowed_grid_refs if allowed_grid_refs else None,
    )

    safe_notes: list[dict[str, Any]] = []
    notes = parsed.get("dispatch_notes", [])
    if isinstance(notes, list):
        for n in notes:
            if not isinstance(n, dict):
                continue
            g = str(n.get("grid_ref", "")).strip().upper()
            if g not in allowed_grid_refs:
                continue
            crew = clean_plain_text(str(n.get("crew_unit", "")))
            rat = clean_plain_text(str(n.get("rationale", "")))
            if _FORBIDDEN_LEAK_RE.search(crew) or _FORBIDDEN_LEAK_RE.search(rat):
                continue
            safe_notes.append({"grid_ref": g, "crew_unit": crew, "rationale": rat})

    return safe_summary, safe_notes
