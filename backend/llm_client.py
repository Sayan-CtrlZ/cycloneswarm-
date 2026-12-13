"""Unified OpenAI-compatible LLM gateway led by Gemini via Prune (withprune.com).

Loads credentials dynamically from .env (plus optional in-memory session overrides)
so operators can run Gemini through Prune's key vault, spend caps, and signed
receipts, with Featherless and deterministic offline templates as fallbacks.
"""
from __future__ import annotations

import os
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv

ENV_PATH = Path(__file__).resolve().parents[1] / ".env"

PRUNE_BASE_URL = "https://api.withprune.com/v1"
PRUNE_DEFAULT_MODEL = "gemini-2.5-flash"
FEATHERLESS_BASE_URL = "https://api.featherless.ai/v1"
FEATHERLESS_DEFAULT_MODEL = "Qwen/Qwen2.5-7B-Instruct"

AVAILABLE_PRUNE_MODELS = [
    "gemini-2.5-flash",
    "gemini-2.5-pro",
    "gemini-2.0-flash",
    "gpt-4o-mini",
]


@dataclass
class _RuntimeAiConfig:
    preferred_provider: str = "auto"  # auto | prune | featherless | offline
    session_prune_key: str = ""
    session_prune_model: str = ""
    session_llm_key: str = ""
    last_provider_used: str = "deterministic"
    last_model_used: str = "template"
    last_latency_ms: int | None = None
    last_error: str | None = None
    last_prune_receipt: dict[str, Any] | None = None
    total_calls: int = 0
    history: list[dict[str, Any]] = field(default_factory=list)


_RUNTIME = _RuntimeAiConfig()


def _reload_env() -> None:
    if ENV_PATH.exists():
        load_dotenv(ENV_PATH, override=True)


def _resolve_provider_chain() -> list[tuple[str, str, str, str]]:
    """Return ordered list of (provider_name, base_url, api_key, model) candidates."""
    _reload_env()
    prune_key = (_RUNTIME.session_prune_key or os.getenv("PRUNE_API_KEY", "")).strip()
    prune_model = (_RUNTIME.session_prune_model or os.getenv("PRUNE_MODEL", "") or PRUNE_DEFAULT_MODEL).strip()

    llm_key = (_RUNTIME.session_llm_key or os.getenv("LLM_API_KEY", "")).strip()
    llm_url = (os.getenv("LLM_BASE_URL", "") or FEATHERLESS_BASE_URL).strip().rstrip("/")
    llm_model = (os.getenv("LLM_MODEL", "") or FEATHERLESS_DEFAULT_MODEL).strip()

    candidates: dict[str, tuple[str, str, str, str]] = {}
    if prune_key:
        candidates["prune"] = ("prune", PRUNE_BASE_URL, prune_key, prune_model)
    if llm_key:
        name = "featherless" if "featherless" in llm_url else "custom"
        candidates["featherless"] = (name, llm_url, llm_key, llm_model)

    pref = _RUNTIME.preferred_provider
    if pref == "offline":
        return []
    if pref in candidates:
        rest = [v for k, v in candidates.items() if k != pref]
        return [candidates[pref], *rest]

    order = ("prune", "featherless")
    return [candidates[k] for k in order if k in candidates]


def configure_runtime_ai(
    *,
    preferred_provider: str | None = None,
    prune_api_key: str | None = None,
    prune_model: str | None = None,
    llm_api_key: str | None = None,
    clear_session_keys: bool = False,
) -> dict[str, Any]:
    """Update in-memory AI provider preferences without writing secrets to disk."""
    if clear_session_keys:
        _RUNTIME.session_prune_key = ""
        _RUNTIME.session_llm_key = ""
    if preferred_provider in ("auto", "prune", "featherless", "offline"):
        _RUNTIME.preferred_provider = preferred_provider
    if prune_api_key is not None and prune_api_key.strip():
        _RUNTIME.session_prune_key = prune_api_key.strip()
        _RUNTIME.last_error = None
    if prune_model is not None and prune_model.strip():
        _RUNTIME.session_prune_model = prune_model.strip()
    if llm_api_key is not None and llm_api_key.strip():
        _RUNTIME.session_llm_key = llm_api_key.strip()
        _RUNTIME.last_error = None
    return get_ai_status()


def get_ai_status() -> dict[str, Any]:
    """Return safe AI provider configuration status (never exposing raw keys)."""
    _reload_env()
    prune_key = (_RUNTIME.session_prune_key or os.getenv("PRUNE_API_KEY", "")).strip()
    llm_key = (_RUNTIME.session_llm_key or os.getenv("LLM_API_KEY", "")).strip()

    prune_model = (_RUNTIME.session_prune_model or os.getenv("PRUNE_MODEL", "") or PRUNE_DEFAULT_MODEL).strip()
    llm_model = (os.getenv("LLM_MODEL", "") or FEATHERLESS_DEFAULT_MODEL).strip()

    chain = _resolve_provider_chain()
    active = chain[0] if chain else None

    return {
        "preferred_provider": _RUNTIME.preferred_provider,
        "active_provider": active[0] if active else "deterministic",
        "active_model": active[3] if active else "verified-template",
        "available_prune_models": AVAILABLE_PRUNE_MODELS,
        "providers": {
            "prune": {
                "configured": bool(prune_key),
                "source": "session" if _RUNTIME.session_prune_key else ("env" if prune_key else "none"),
                "model": prune_model,
                "base_url": PRUNE_BASE_URL,
            },
            "featherless": {
                "configured": bool(llm_key),
                "source": "session" if _RUNTIME.session_llm_key else ("env" if llm_key else "none"),
                "model": llm_model,
                "base_url": (os.getenv("LLM_BASE_URL", "") or FEATHERLESS_BASE_URL).strip(),
            },
        },
        "last_provider_used": _RUNTIME.last_provider_used,
        "last_model_used": _RUNTIME.last_model_used,
        "last_latency_ms": _RUNTIME.last_latency_ms,
        "last_error": _RUNTIME.last_error,
        "last_prune_receipt": _RUNTIME.last_prune_receipt,
        "total_calls": _RUNTIME.total_calls,
    }


def _extract_content_and_usage(data: dict[str, Any], fallback_model: str) -> tuple[str, dict[str, Any], str]:
    """Support both OpenAI (`choices`) and Gemini-via-Prune (`candidates`) response shapes."""
    if isinstance(data.get("choices"), list) and data["choices"]:
        msg = data["choices"][0].get("message") or {}
        content = str(msg.get("content") or "").strip()
        usage = data.get("usage") or {}
        model_used = str(data.get("model") or fallback_model)
        return content, usage, model_used

    if isinstance(data.get("candidates"), list) and data["candidates"]:
        cand = data["candidates"][0] or {}
        parts = (cand.get("content") or {}).get("parts") or []
        texts = [
            str(p.get("text"))
            for p in parts
            if isinstance(p, dict) and p.get("text") and not p.get("thought")
        ]
        if not texts:
            texts = [str(p.get("text")) for p in parts if isinstance(p, dict) and p.get("text")]
        content = "".join(texts).strip()
        usage = data.get("usageMetadata") or data.get("usage") or {}
        model_used = str(data.get("modelVersion") or fallback_model)
        return content, usage, model_used

    raise KeyError(f"Unrecognized LLM response keys: {list(data.keys())}")


async def chat_completion(
    *,
    messages: list[dict[str, str]],
    temperature: float = 0.1,
    max_tokens: int = 1000,
    timeout_s: float = 15.0,
    json_mode: bool = False,
) -> dict[str, Any] | None:
    """Call the highest-priority configured AI provider; return None if offline or all fail."""
    chain = _resolve_provider_chain()
    if not chain:
        return None

    errors: list[str] = []
    for provider_name, base_url, api_key, model in chain:
        body: dict[str, Any] = {
            "model": model,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "messages": messages,
        }
        if json_mode and provider_name == "prune":
            body["response_format"] = {"type": "json_object"}

        t0 = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=timeout_s) as client:
                resp = await client.post(
                    f"{base_url}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json=body,
                )
                # Retry once without response_format if upstream Gemini/proxy rejects json_object
                if resp.status_code == 400 and "response_format" in body:
                    body.pop("response_format", None)
                    resp = await client.post(
                        f"{base_url}/chat/completions",
                        headers={
                            "Authorization": f"Bearer {api_key}",
                            "Content-Type": "application/json",
                        },
                        json=body,
                    )

            latency_ms = int((time.perf_counter() - t0) * 1000)
            if resp.status_code == 200:
                data = resp.json()
                content, usage, actual_model = _extract_content_and_usage(data, model)
                prune_meta = data.get("prune_metadata")
                _RUNTIME.last_provider_used = provider_name
                _RUNTIME.last_model_used = actual_model
                _RUNTIME.last_latency_ms = latency_ms
                _RUNTIME.last_error = None
                _RUNTIME.last_prune_receipt = prune_meta
                _RUNTIME.total_calls += 1
                return {
                    "content": content,
                    "provider": provider_name,
                    "model": actual_model,
                    "latency_ms": latency_ms,
                    "usage": usage,
                    "prune_metadata": prune_meta,
                }
            errors.append(f"{provider_name} HTTP {resp.status_code}: {resp.text[:180]}")
        except Exception as exc:
            errors.append(f"{provider_name} error: {exc}")

    _RUNTIME.last_error = "; ".join(errors) if errors else "No AI provider available"
    return None
