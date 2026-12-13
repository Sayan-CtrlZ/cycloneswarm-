"use client";

import React from "react";
import type { TimelineKeyframe } from "@/types/cyclone";
import { formatDuration } from "@/utils/offlineHelpers";

interface TimelineBarProps {
  frames: TimelineKeyframe[];
  scrubIndex: number | null;
  playing: boolean;
  onScrub: (idx: number | null) => void;
  onTogglePlay: () => void;
}

export default function TimelineBar({
  frames,
  scrubIndex,
  playing,
  onScrub,
  onTogglePlay,
}: TimelineBarProps) {
  if (frames.length < 2) return null;

  const activeIdx = scrubIndex !== null ? Math.min(frames.length - 1, Math.max(0, scrubIndex)) : frames.length - 1;
  const curFrame = frames[activeIdx];
  const isLiveTail = scrubIndex === null;

  return (
    <div className="timeline-bar no-print">
      <button
        className="sb-btn sb-btn-sm"
        onClick={onTogglePlay}
        title="Play or pause timeline replay"
      >
        {playing ? "Pause Replay" : "Replay"}
      </button>

      <span className="mono" style={{ fontSize: 11, color: "var(--text-secondary)", minWidth: 44 }}>
        {formatDuration(curFrame?.elapsed_s ?? 0)}
      </span>

      <input
        type="range"
        className="timeline-range"
        aria-label="Timeline replay scrubber"
        min={0}
        max={frames.length - 1}
        value={activeIdx}
        onChange={(e) => onScrub(Number(e.target.value))}
      />

      <span className="mono" style={{ fontSize: 11, color: "var(--brand)", minWidth: 48, textAlign: "right" }}>
        {(curFrame?.coverage_pct ?? 0).toFixed(0)}%
      </span>

      {!isLiveTail && (
        <button
          className="sb-btn sb-btn-sm sb-btn-primary"
          onClick={() => onScrub(null)}
        >
          Live View
        </button>
      )}
    </div>
  );
}
