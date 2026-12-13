import React from "react";

const CYBERWAVE_PUBLIC_URL =
  "https://cyberwave.com/sayans-workspace/envs/cycloneswarm-mega-odisha-coast-100x80m";
const CYBERWAVE_EMBED_URL =
  "https://cyberwave.com/embed?uuid=e5a14e25-75af-4c2c-9d16-1a20c0da1007&t=KSnAspW_LsPztcOEZ828xiX36eT1HYRJpZ5YueSUxvk";

export default function DigitalTwinPage() {
  return (
    <main
      style={{
        position: "relative",
        width: "100vw",
        height: "100vh",
        overflow: "hidden",
        background: "#000",
      }}
    >
      <a
        href={CYBERWAVE_PUBLIC_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="sb-btn sb-btn-sm sb-btn-primary"
        style={{
          position: "fixed",
          top: 14,
          right: 14,
          zIndex: 50,
          textDecoration: "none",
          whiteSpace: "nowrap",
          boxShadow: "0 4px 16px rgba(0, 0, 0, 0.45)",
        }}
      >
        Open in Cyberwave ↗
      </a>

      <iframe
        src={CYBERWAVE_EMBED_URL}
        title="Cyberwave live environment"
        width={960}
        height={540}
        style={{
          border: 0,
          width: "100%",
          height: "100%",
          display: "block",
        }}
        allow="autoplay; fullscreen"
        allowFullScreen
        referrerPolicy="no-referrer"
      />
    </main>
  );
}
