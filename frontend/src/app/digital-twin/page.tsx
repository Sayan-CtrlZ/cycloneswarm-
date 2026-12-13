"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

const CYBERWAVE_PUBLIC_URL =
  "https://cyberwave.com/sayans-workspace/envs/cycloneswarm-mega-odisha-coast-100x80m";
const CYBERWAVE_EMBED_URL =
  "https://cyberwave.com/embed?uuid=e5a14e25-75af-4c2c-9d16-1a20c0da1007&t=KSnAspW_LsPztcOEZ828xiX36eT1HYRJpZ5YueSUxvk";

export default function DigitalTwinPage() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches) {
      setTheme("light");
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  return (
    <div className="studio-root">
      <header className="studio-header">
        <div className="header-left">
          <span className="brand-mark" aria-hidden="true">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
              <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
            </svg>
          </span>
          <span className="brand-name">CycloneSwarm</span>
          <span className="header-slash">/</span>
          <span className="seed-pill">Cyberwave Live Digital Twin · 100m × 80m Odisha Coast</span>
        </div>

        <div className="header-controls">
          <Link href="/" className="sb-btn" style={{ textDecoration: "none", whiteSpace: "nowrap" }}>
            ← Survey Studio
          </Link>
          <a
            href={CYBERWAVE_PUBLIC_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="sb-btn sb-btn-primary"
            style={{ textDecoration: "none", whiteSpace: "nowrap" }}
          >
            Open in Cyberwave ↗
          </a>
          <button
            className="sb-btn"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            title="Toggle Light / Dark theme"
          >
            {theme === "dark" ? "Light" : "Dark"}
          </button>
        </div>
      </header>

      <main
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: 16,
          background: "var(--bg)",
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            maxWidth: 1440,
            background: "var(--surface-100)",
            border: "1px solid var(--border)",
            borderRadius: 10,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <iframe
            src={CYBERWAVE_EMBED_URL}
            title="Cyberwave live environment"
            width={960}
            height={540}
            style={{
              border: 0,
              width: "100%",
              height: "100%",
              flex: 1,
              minHeight: 540,
            }}
            allow="autoplay; fullscreen"
            allowFullScreen
            referrerPolicy="no-referrer"
          />
        </div>
      </main>
    </div>
  );
}
