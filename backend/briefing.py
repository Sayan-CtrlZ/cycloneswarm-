"""Multilingual fact-guardrailed briefing generator (PRD Section 7 E1-E3 & Section 11).

All numbers, grid references, causes, and recommended actions originate from deterministic
code. An external AI model (Groq, Prune Gateway, or Featherless) only phrases the officer
briefing around the verified JSON facts and must pass strict token guardrails; otherwise
curated EN, HI, and OR templates run cleanly.
"""
from __future__ import annotations

import hashlib
import json
from typing import Any

from guardrails import clean_plain_text, enforce_output_guardrails
from issue_library import ISSUE_SPECS
from llm_client import chat_completion, get_ai_status
from models import ScenarioSnapshot

_BRIEFING_CACHE: dict[str, dict[str, Any]] = {}

_TYPE_HI = {
    "bridge_damaged": "पुल क्षतिग्रस्त",
    "power_line_down": "बिजली की लाइन टूटी",
    "road_flooded": "सड़क जलमग्न",
    "embankment_breach": "तटबंध टूटा",
    "road_blocked": "सड़क अवरुद्ध",
    "houses_damaged": "मकान क्षतिग्रस्त",
}

_CAUSE_HI = {
    "flood water scouring the bridge base": "बाढ़ के पानी से पुल की नींव का कटाव",
    "cyclone storm surge collapsed concrete span": "चक्रवाती तूफ़ानी लहर से कंक्रीट हिस्सा टूटा",
    "debris impact weakened bridge piers": "मलबे की टक्कर से पुल के खंभे कमजोर हुए",
    "pole snapped by strong winds": "तेज़ हवा से बिजली का खंभा टूटा",
    "uprooted tree pulled down overhead lines": "उखड़े पेड़ से ऊपरी तार नीचे गिरे",
    "pole foundation undercut by flood current": "बाढ़ के बहाव से खंभे की नींव खिसकी",
    "tidal surge overtopped coastal highway": "ज्वारीय लहर से तटीय राजमार्ग डूबा",
    "river overflow submerging low-lying bend": "नदी के उफान से निचला मोड़ जलमग्न",
    "blocked culverts trapping storm water": "बंद पुलिया के कारण तूफ़ानी पानी भरा",
    "river overflow after heavy rain": "भारी बारिश के बाद नदी का पानी ऊपर से बहा",
    "storm surge eroded outer sea wall": "तूफ़ानी लहर से बाहरी समुद्री तटबंध कटा",
    "high-velocity runoff undercut coastal bund": "तेज़ बहाव से तटीय बांध नीचे से कटा",
    "fallen palm blocking highway lane": "गिरे ताड़ के पेड़ से राजमार्ग बंद",
    "uprooted banyan across village approach road": "गाँव की सड़क पर उखड़ा बरगद गिरा",
    "wind-blown debris obstructing single-lane road": "तेज़ हवा के मलबे से सड़क अवरुद्ध",
    "cyclone gusts tore off roof sheets": "चक्रवाती हवा से छत की चादरें उड़ीं",
    "standing flood water around village plinths": "गाँव के घरों के चारों ओर बाढ़ का पानी जमा",
    "falling tree struck coastal shelter roofs": "पेड़ गिरने से तटीय आश्रय की छत टूटी",
}

_TYPE_OR = {
    "bridge_damaged": "ପୋଲ କ୍ଷତିଗ୍ରସ୍ତ",
    "power_line_down": "ବିଦ୍ୟୁତ ତାର ଛିଣ୍ଡିଛି",
    "road_flooded": "ରାସ୍ତା ଜଳମଗ୍ନ",
    "embankment_breach": "ନଦୀବନ୍ଧ ଭାଙ୍ଗିଛି",
    "road_blocked": "ରାସ୍ତା ଅବରୋଧ",
    "houses_damaged": "ଘର କ୍ଷତିଗ୍ରସ୍ତ",
}

_CAUSE_OR = {
    "flood water scouring the bridge base": "ବନ୍ୟା ଜଳରେ ପୋଲ ମୂଳ ଧୋଇଯାଇଛି",
    "cyclone storm surge collapsed concrete span": "ବାତ୍ୟା ଜୁଆରରେ କଂକ୍ରିଟ ଅଂଶ ଭୁଶୁଡ଼ିଛି",
    "debris impact weakened bridge piers": "ଆବର୍ଜନା ଧକ୍କାରେ ପୋଲ ଖୁଣ୍ଟ ଦୁର୍ବଳ ହୋଇଛି",
    "pole snapped by strong winds": "ପ୍ରବଳ ପବନରେ ବିଦ୍ୟୁତ ଖୁଣ୍ଟ ଭାଙ୍ଗିଛି",
    "uprooted tree pulled down overhead lines": "ଉପୁଡ଼ିଥିବା ଗଛ ତାର ଟାଣି ନେଇଛି",
    "pole foundation undercut by flood current": "ବନ୍ୟା ସୁଅରେ ଖୁଣ୍ଟ ମୂଳ କ୍ଷୟ ହୋଇଛି",
    "tidal surge overtopped coastal highway": "ସମୁଦ୍ର ଜୁଆରରେ ଉପକୂଳ ରାଜପଥ ବୁଡ଼ିଛି",
    "river overflow submerging low-lying bend": "ନଦୀ ଉଛୁଳି ତଳୁଆ ମୋଡ଼ ବୁଡ଼ାଇଛି",
    "blocked culverts trapping storm water": "କଲଭର୍ଟ ବନ୍ଦ ହେବାରୁ ବର୍ଷା ପାଣି ଜମିଛି",
    "river overflow after heavy rain": "ପ୍ରବଳ ବର୍ଷା ପରେ ନଦୀ ଜଳ ଉଛୁଳିଛି",
    "storm surge eroded outer sea wall": "ସମୁଦ୍ର ଜୁଆରରେ ବାହ୍ୟ ବନ୍ଧ କ୍ଷୟ ହୋଇଛି",
    "high-velocity runoff undercut coastal bund": "ପ୍ରଖର ସ୍ରୋତରେ ଉପକୂଳ ବନ୍ଧ ଭାଙ୍ଗିଛି",
    "fallen palm blocking highway lane": "ପଡ଼ିଥିବା ତାଳଗଛ ରାଜପଥ ଅବରୋଧ କରିଛି",
    "uprooted banyan across village approach road": "ଉପୁଡ଼ିଥିବା ବରଗଛ ଗାଁ ରାସ୍ତା ବନ୍ଦ କରିଛି",
    "wind-blown debris obstructing single-lane road": "ପବନରେ ଉଡ଼ିଥିବା ଆବର୍ଜନା ରାସ୍ତା ବନ୍ଦ କରିଛି",
    "cyclone gusts tore off roof sheets": "ବାତ୍ୟା ପବନରେ ଘର ଛପର ଉଡ଼ିଯାଇଛି",
    "standing flood water around village plinths": "ଗାଁ ଘର ଚାରିପାଖେ ବନ୍ୟା ପାଣି ଜମିଛି",
    "falling tree struck coastal shelter roofs": "ଗଛ ପଡ଼ି ଆଶ୍ରୟସ୍ଥଳ ଛାତ ଭାଙ୍ଗିଛି",
}


def format_mmss(elapsed_s: float) -> str:
    mins = int(elapsed_s // 60)
    secs = int(elapsed_s % 60)
    return f"{mins:02d}:{secs:02d}"


def build_facts_payload(snapshot: ScenarioSnapshot) -> dict[str, Any]:
    active_issues = [i for i in snapshot.issues if i.status != "dismissed"]
    ordered = sorted(active_issues, key=lambda x: (x.priority, x.elapsed_s))
    high = [i for i in ordered if i.priority == 1]
    medium = [i for i in ordered if i.priority == 2]
    low = [i for i in ordered if i.priority == 3]

    def _serialize(i) -> dict[str, Any]:
        spec = ISSUE_SPECS.get(i.type)
        return {
            "id": i.id,
            "type": i.type,
            "title": i.title,
            "grid_ref": i.grid_ref,
            "cause": i.cause,
            "recommended_action": i.recommended_action or (spec.recommended_action if spec else ""),
            "drone_id": i.drone_id,
            "priority_label": i.priority_label,
            "confidence": round(i.confidence, 2),
            "status": i.status,
            "landmark_name": i.landmark_name,
        }

    return {
        "run_id": snapshot.run_id,
        "seed": snapshot.seed,
        "status": snapshot.status.value,
        "elapsed_mmss": format_mmss(snapshot.elapsed_s),
        "coverage_pct": round(snapshot.coverage_pct, 1),
        "drones_used": snapshot.drone_count,
        "faulted_drones": snapshot.faulted_drones,
        "total_issues": len(ordered),
        "high_priority_count": len(high),
        "medium_priority_count": len(medium),
        "low_priority_count": len(low),
        "high_priority_issues": [_serialize(i) for i in high],
        "medium_priority_issues": [_serialize(i) for i in medium],
        "simulated": True,
    }


def _template_en(facts: dict[str, Any]) -> str:
    verb = "complete" if facts["status"] == "completed" else "in progress"
    header = (
        f"Survey {verb} in {facts['elapsed_mmss']}. "
        f"{facts['total_issues']} issues found, {facts['high_priority_count']} high priority."
    )
    highs = facts["high_priority_issues"]
    if highs:
        parts = [f"{i['title'].lower()} at {i['grid_ref']} ({i['cause']})" for i in highs]
        high_line = "High priority: " + "; ".join(parts) + "."
    else:
        high_line = "High priority: none reported so far."

    meds = facts["medium_priority_issues"]
    if meds:
        m_parts = [f"{i['title'].lower()} at {i['grid_ref']} ({i['cause']})" for i in meds[:4]]
        med_line = "Medium priority: " + "; ".join(m_parts) + ("." if len(meds) <= 4 else f"; plus {len(meds) - 4} more.")
    else:
        med_line = ""

    footer = f"Coverage: {facts['coverage_pct']:.0f}% of land area. Drones used: {facts['drones_used']}."
    return "\n\n".join(p for p in (header, high_line, med_line, footer) if p)


def _template_hi(facts: dict[str, Any]) -> str:
    verb = "पूरा हुआ" if facts["status"] == "completed" else "जारी है"
    header = (
        f"सर्वेक्षण {facts['elapsed_mmss']} में {verb}। "
        f"कुल {facts['total_issues']} समस्याएँ मिलीं, जिनमें {facts['high_priority_count']} उच्च प्राथमिकता वाली हैं।"
    )
    highs = facts["high_priority_issues"]
    if highs:
        parts = [
            f"{i['grid_ref']} पर {_TYPE_HI.get(i['type'], i['title'])} ({_CAUSE_HI.get(i['cause'], i['cause'])})"
            for i in highs
        ]
        high_line = "उच्च प्राथमिकता: " + "; ".join(parts) + "।"
    else:
        high_line = "उच्च प्राथमिकता: अभी तक कोई गंभीर क्षति नहीं मिली।"

    meds = facts["medium_priority_issues"]
    if meds:
        m_parts = [
            f"{i['grid_ref']} पर {_TYPE_HI.get(i['type'], i['title'])} ({_CAUSE_HI.get(i['cause'], i['cause'])})"
            for i in meds[:4]
        ]
        med_line = "मध्यम प्राथमिकता: " + "; ".join(m_parts) + "।"
    else:
        med_line = ""

    footer = f"भूमि कवरेज: {facts['coverage_pct']:.0f}%। उपयोग किए गए ड्रोन: {facts['drones_used']}।"
    return "\n\n".join(p for p in (header, high_line, med_line, footer) if p)


def _template_or(facts: dict[str, Any]) -> str:
    verb = "ଶେଷ ହୋଇଛି" if facts["status"] == "completed" else "ଚାଲିଛି"
    header = (
        f"ସର୍ଭେ {facts['elapsed_mmss']} ରେ {verb}। "
        f"ମୋଟ {facts['total_issues']} ଟି ସମସ୍ୟା ମିଳିଛି, ସେଥିମଧ୍ୟରୁ {facts['high_priority_count']} ଟି ଉଚ୍ଚ ପ୍ରାଥମିକତା ଅଟେ।"
    )
    highs = facts["high_priority_issues"]
    if highs:
        parts = [
            f"{i['grid_ref']} ରେ {_TYPE_OR.get(i['type'], i['title'])} ({_CAUSE_OR.get(i['cause'], i['cause'])})"
            for i in highs
        ]
        high_line = "ଉଚ୍ଚ ପ୍ରାଥମିକତା: " + "; ".join(parts) + "।"
    else:
        high_line = "ଉଚ୍ଚ ପ୍ରାଥମିକତା: ଏପର୍ଯ୍ୟନ୍ତ କୌଣସି ଗୁରୁତର କ୍ଷତି ମିଳିନାହିଁ।"

    meds = facts["medium_priority_issues"]
    if meds:
        m_parts = [
            f"{i['grid_ref']} ରେ {_TYPE_OR.get(i['type'], i['title'])} ({_CAUSE_OR.get(i['cause'], i['cause'])})"
            for i in meds[:4]
        ]
        med_line = "ମଧ୍ୟମ ପ୍ରାଥମିକତା: " + "; ".join(m_parts) + "।"
    else:
        med_line = ""

    footer = f"ଭୂମି କଭରେଜ୍: {facts['coverage_pct']:.0f}%। ବ୍ୟବହୃତ ଡ୍ରୋନ୍: {facts['drones_used']}।"
    return "\n\n".join(p for p in (header, high_line, med_line, footer) if p)


def _passes_guardrails(text: str, facts: dict[str, Any]) -> bool:
    """Verify every count and high-priority grid reference from code appears verbatim."""
    required_tokens = [str(facts["total_issues"]), str(facts["high_priority_count"])]
    for issue in facts["high_priority_issues"]:
        required_tokens.append(issue["grid_ref"])
    return all(tok in text for tok in required_tokens)


async def generate_briefing(
    snapshot: ScenarioSnapshot,
    lang: str = "en",
    *,
    force_refresh: bool = False,
) -> dict[str, Any]:
    """Generate a fact-checked briefing in en | hi | or with caching and template fallback."""
    lang = lang.lower().strip()
    if lang not in ("en", "hi", "or"):
        lang = "en"

    facts = build_facts_payload(snapshot)
    ai_status = get_ai_status()
    active_provider = ai_status["active_provider"]
    active_model = ai_status["active_model"]

    facts_hash = hashlib.sha256(
        json.dumps(facts, sort_keys=True, ensure_ascii=False).encode("utf-8")
    ).hexdigest()[:16]
    cache_key = f"{active_provider}:{active_model}:{lang}:{facts_hash}"
    if not force_refresh and cache_key in _BRIEFING_CACHE:
        return _BRIEFING_CACHE[cache_key]

    source = "template"
    provider = "deterministic"
    model = "verified-template"
    latency_ms = 0
    prune_metadata = None
    guardrail_verified = True

    text = {
        "en": _template_en(facts),
        "hi": _template_hi(facts),
        "or": _template_or(facts),
    }[lang]

    if active_provider != "deterministic":
        lang_name = {
            "en": "English",
            "hi": "Hindi (pure Devanagari script, keeping ASCII digits like 14, 7 and ASCII grid codes like C4, B2 verbatim)",
            "or": "Odia (pure Odia script only, keeping ASCII digits like 14, 7 and ASCII grid codes like C4, B2 verbatim; never output JSON key names or other scripts)",
        }[lang]
        sys_prompt = (
            f"You are CycloneSwarm AI, an Odisha emergency operations briefer. Write a crisp plain-text briefing in {lang_name} "
            "that a district collector can read in under 45 seconds. "
            "Use ONLY the JSON facts provided. Do not print raw JSON key names, markdown (** or #), or any AI model/provider names. "
            "Preserve EVERY ASCII number (total issue count, high-priority count, coverage %), "
            "EVERY grid reference (like C4, B2), and the physical cause for every high-priority issue. "
            "Include recommended first actions briefly. Never invent new locations, causes, or issue counts."
        )
        llm_resp = await chat_completion(
            messages=[
                {"role": "system", "content": sys_prompt},
                {"role": "user", "content": json.dumps(facts, ensure_ascii=False)},
            ],
            temperature=0.1,
            max_tokens=700,
            timeout_s=12.0,
        )
        if llm_resp:
            candidate = clean_plain_text(llm_resp["content"])
            allowed_grids = {i["grid_ref"] for i in facts["high_priority_issues"] + facts["medium_priority_issues"]}
            safe_candidate, no_leaks = enforce_output_guardrails(
                candidate,
                fallback_text=text,
                allowed_grid_refs=allowed_grids if allowed_grids else None,
            )
            if no_leaks and _passes_guardrails(safe_candidate, facts):
                text = safe_candidate
                provider = "cycloneswarm-ai"
                model = "cycloneswarm-ai"
                latency_ms = llm_resp["latency_ms"]
                prune_metadata = llm_resp.get("prune_metadata")
                source = "cycloneswarm-ai"
            else:
                guardrail_verified = False

    result = {
        "lang": lang,
        "text": text,
        "facts": facts,
        "source": source,
        "provider": provider,
        "model": model,
        "latency_ms": latency_ms,
        "guardrail_verified": guardrail_verified,
        "prune_metadata": prune_metadata,
        "cached": False,
        "simulated": True,
        "banner": "SIMULATED DATA — Synthetic Odisha cyclone scenario for demonstration only.",
    }
    _BRIEFING_CACHE[cache_key] = {**result, "cached": True}
    return result
