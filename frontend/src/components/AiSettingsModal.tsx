"use client";

import React, { useEffect, useState } from "react";
import type { AiStatusResponse } from "@/types/cyclone";

interface AiSettingsModalProps {
  open: boolean;
  aiStatus: AiStatusResponse | null;
  offlineMode: boolean;
  onClose: () => void;
  onSave: (payload: {
    preferred_provider: string;
    prune_api_key?: string;
    prune_model?: string;
    llm_api_key?: string;
    clear_session_keys?: boolean;
  }) => Promise<void>;
}

export default function AiSettingsModal({
  open,
  aiStatus,
  offlineMode,
  onClose,
  onSave,
}: AiSettingsModalProps) {
  const [preferred, setPreferred] = useState(aiStatus?.preferred_provider || "auto");
  const [pruneModel, setPruneModel] = useState(
    aiStatus?.providers.prune.model || "gemini-2.5-flash"
  );
  const [pruneKeyInput, setPruneKeyInput] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (aiStatus) {
      setPreferred(aiStatus.preferred_provider || "auto");
      setPruneModel(aiStatus.providers.prune.model || "gemini-2.5-flash");
    }
  }, [aiStatus, open]);

  if (!open) return null;

  const models = aiStatus?.available_prune_models || [
    "gemini-2.5-flash",
    "gemini-2.5-pro",
    "gemini-2.0-flash",
    "gpt-4o-mini",
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        preferred_provider: preferred,
        prune_model: pruneModel,
        ...(pruneKeyInput.trim() ? { prune_api_key: pruneKeyInput.trim() } : {}),
      });
      setPruneKeyInput("");
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="AI Provider Settings">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>Gemini via Prune AI Gateway</div>
            <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
              Vaults your Gemini key at app.withprune.com with spend caps &amp; signed receipts
            </div>
          </div>
          <button className="sb-btn sb-btn-ghost sb-btn-icon" onClick={onClose} aria-label="Close settings">
            ×
          </button>
        </div>

        <div className="ops-card">
          <div className="ops-card-title">
            <span>Active Runtime</span>
            <span className="badge badge-brand">
              {offlineMode ? "offline-template" : aiStatus?.active_provider || "deterministic"}
            </span>
          </div>
          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            Model: <span className="mono">{aiStatus?.active_model || "verified-template"}</span>
            {aiStatus?.last_latency_ms ? ` · Last call: ${aiStatus.last_latency_ms}ms` : ""}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11 }}>
            <span className={`badge ${aiStatus?.providers.prune.configured ? "badge-brand" : "badge-neutral"}`}>
              Prune (Gemini): {aiStatus?.providers.prune.configured ? `Ready (${aiStatus.providers.prune.source})` : "Not set"}
            </span>
            <span className={`badge ${aiStatus?.providers.featherless.configured ? "badge-brand" : "badge-neutral"}`}>
              Featherless: {aiStatus?.providers.featherless.configured ? "Ready" : "Not set"}
            </span>
          </div>
          {aiStatus?.last_prune_receipt && (
            <div className="mono" style={{ fontSize: 10, color: "var(--brand)" }}>
              Last Prune Receipt: {JSON.stringify(aiStatus.last_prune_receipt)}
            </div>
          )}
          {aiStatus?.last_error && (
            <div style={{ fontSize: 11, color: "var(--danger)" }}>Last error: {aiStatus.last_error}</div>
          )}
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Preferred Provider</span>
            <select className="sb-select" value={preferred} onChange={(e) => setPreferred(e.target.value)}>
              <option value="auto">Auto (Gemini via Prune → Featherless → Deterministic)</option>
              <option value="prune">Prune AI Gateway (api.withprune.com/v1)</option>
              <option value="featherless">Featherless AI (api.featherless.ai/v1)</option>
              <option value="offline">Deterministic Templates Only</option>
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>Gemini Model (via Prune)</span>
            <select className="sb-select" value={pruneModel} onChange={(e) => setPruneModel(e.target.value)}>
              {models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>
              Session Prune API Key (optional — held in backend RAM only)
            </span>
            <input
              type="password"
              className="sb-input mono"
              placeholder="prune_... (or set PRUNE_API_KEY in .env)"
              value={pruneKeyInput}
              onChange={(e) => setPruneKeyInput(e.target.value)}
              autoComplete="off"
            />
          </label>

          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
            1. Vault your Gemini API key at <code>app.withprune.com</code>.<br />
            2. Paste <code>PRUNE_API_KEY=prune_...</code> into <code>.env</code> (hot-reloads automatically) or above for this session.
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 4 }}>
            <button
              type="button"
              className="sb-btn"
              disabled={saving || offlineMode}
              onClick={async () => {
                setSaving(true);
                try {
                  await onSave({ preferred_provider: "auto", clear_session_keys: true });
                } finally {
                  setSaving(false);
                }
              }}
            >
              Clear Session Keys
            </button>
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" className="sb-btn sb-btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="sb-btn sb-btn-primary" disabled={saving || offlineMode}>
                {saving ? "Saving..." : "Apply"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
