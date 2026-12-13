# CycloneSwarm AI & Guardrails

CycloneSwarm AI provides multilingual emergency briefings (**English**, **Hindi**, **Odia**), structured crew dispatch triage, and mission-scoped Q&A. It is designed so that **deterministic code owns all facts, counts, coordinates, and causes**, while an LLM is used strictly as a constrained phrasing and synthesis layer.

The same guardrail pipeline is implemented in both:
- **Backend:** [`backend/guardrails.py`](../backend/guardrails.py), [`backend/llm_client.py`](../backend/llm_client.py), [`backend/briefing.py`](../backend/briefing.py), [`backend/ai_analysis.py`](../backend/ai_analysis.py)
- **Vercel Serverless:** [`frontend/src/lib/aiServer.ts`](../frontend/src/lib/aiServer.ts)

---

## 1. Provider Chain & Fallback Order

1. **Prune AI Gateway (`https://api.withprune.com/v1`)** — activated when `PRUNE_API_KEY` is set (default model `gemini-2.5-flash`). Supports both OpenAI `choices` and Gemini-native `candidates` response payloads, automatic `response_format: { type: "json_object" }` fallback on HTTP `400`, and signed `prune_metadata` receipts.
2. **OpenAI-Compatible / Featherless AI (`LLM_BASE_URL`, default `https://api.featherless.ai/v1`)** — activated when `LLM_API_KEY` is set (default model `Qwen/Qwen2.5-7B-Instruct`).
3. **Deterministic Fallback (Always Available)** — if no API key is configured, an upstream call fails/times out, or output fails any guardrail check, CycloneSwarm serves verified deterministic EN/HI/OR templates (`briefing.py` / `offlineHelpers.ts`) and rule-based crew triage/Q&A.

---

## 2. Pre-Inference Guardrails (Input)

Before any user question (`POST /ai/ask` or `POST /api/ai/ask`) reaches an LLM, `check_officer_query()` / `checkOfficerQuery()` runs:

1. **Sanitization:** Strips ASCII control characters and HTML tags (`<...>`), normalizes whitespace, and enforces minimum/maximum length (`2`–`600` chars).
2. **Prompt-Injection & Exfiltration Filter:** Blocks instructions attempting to override rules (`ignore previous instructions`, `system prompt`, `jailbreak`, `DAN mode`), leak secrets (`.env`, `api_key`, `token`), or execute shell/code (`<script>`, `rm -rf`, `os.system`, `eval(`). Returns `SECURITY_BLOCK_REPLY`.
3. **Identity Lock:** Questions asking `"who are you"`, `"what model are you"`, or `"are you Gemini/GPT/Claude..."` are intercepted locally and answered with `CYCLONESWARM_IDENTITY_REPLY` without hitting upstream providers.
4. **Domain-Scope Gate:** Rejects off-topic prompts (code generation, recipes, trivia, math) and queries lacking CycloneSwarm domain keywords or valid grid/drone references (`A1`–`J8`, `D1`–`D5`, `drone-1`–`drone-5`), returning `OUT_OF_CONTEXT_REPLY`.

---

## 3. Post-Inference Guardrails (Output)

Every LLM response passes through `enforce_output_guardrails()` / `enforceOutputGuardrails()` before reaching the UI:

1. **Markdown Stripping:** `clean_plain_text()` removes code fences, `**bold**`, `__underline__`, and `#` headings for clean plain-text rendering.
2. **Vendor / Secret Leak Filter:** Regex check blocks any accidental mention of internal/external provider or model names (`Gemini`, `Google AI`, `OpenAI`, `ChatGPT`, `GPT-4`, `Claude`, `Anthropic`, `Prune`, `Featherless`, `Groq`, `Llama`, `Qwen`, `Mistral`, `DeepSeek`, `PRUNE_API_KEY`, `CYBERWAVE_API_KEY`). If matched, the response is discarded and replaced with the deterministic fallback.
3. **Grid Coordinate Verification:** Every grid reference (`[A-J][1-8]`) cited in an LLM answer or triage JSON must exist in the current mission's active `allowed_grid_refs` set (detected issues, shelter cells, and staging hub `A8`/`B7`). Hallucinated grid references trigger deterministic fallback.
4. **Briefing Fact Token Check (`_passes_guardrails`):** For EN/HI/OR briefings, the text must preserve verbatim:
   - Total active issue count (`total_issues`)
   - High-priority issue count (`high_priority_count`)
   - Every high-priority `grid_ref`
   - Bilingual scripts preserve ASCII digits and ASCII grid codes (e.g. `F4`, `B2`) so numerals and coordinates remain unambiguous for field dispatchers.

---

## 4. Controlled Issue Taxonomy (`backend/issue_library.py`)

All detected hazards map to 6 deterministic issue types with fixed priority levels, curated physical causes, and default crew dispatch units:

| Type | Priority | Label | Default Dispatch Crew (`ai_analysis.py`) |
| :--- | :--- | :--- | :--- |
| `bridge_damaged` | `1` | `HIGH` | Structural Engineering + Rescue Boat Unit |
| `power_line_down` | `1` | `HIGH` | DISCOM Utility Line Crew |
| `road_flooded` | `1` | `HIGH` | High-Clearance Boat & Traffic Diversion Unit |
| `embankment_breach` | `1` | `HIGH` | Water Resources Sandbagging & Evacuation Team |
| `road_blocked` | `2` | `MEDIUM` | PWD Chainsaw & Debris Loader Unit |
| `houses_damaged` | `2` | `MEDIUM` | NDRF Medical, Tarpaulin & Ration Relief Team |
