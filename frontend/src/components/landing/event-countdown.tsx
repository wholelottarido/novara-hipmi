"use client";

import type { EventScheduleView } from "@hipmi/contracts";
import { useEffect, useState } from "react";

/** Without an end time, the event counts as running for six hours after the start. */
const FALLBACK_DURATION_MS = 6 * 60 * 60 * 1000;

type Phase = { kind: "unknown" } | { kind: "tba" } | { kind: "before"; parts: Array<[string, string]> } | { kind: "live" } | { kind: "ended" };

function phaseAt(schedule: EventScheduleView, now: number | null): Phase {
  if (!schedule.startsAt) return { kind: "tba" };
  if (now === null) return { kind: "unknown" };
  const start = Date.parse(schedule.startsAt);
  const end = schedule.endsAt ? Date.parse(schedule.endsAt) : start + FALLBACK_DURATION_MS;
  if (now >= end) return { kind: "ended" };
  if (now >= start) return { kind: "live" };
  const total = Math.floor((start - now) / 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    kind: "before",
    parts: [
      [pad(Math.floor(total / 86_400)), "Hari"],
      [pad(Math.floor((total % 86_400) / 3_600)), "Jam"],
      [pad(Math.floor((total % 3_600) / 60)), "Menit"],
      [pad(total % 60), "Detik"]
    ]
  };
}

const PLACEHOLDER: Array<[string, string]> = [
  ["--", "Hari"],
  ["--", "Jam"],
  ["--", "Menit"],
  ["--", "Detik"]
];

/**
 * Countdown to the event start. The clock only starts after hydration (the server never renders a
 * time-dependent number), updates once per second and is announced to screen readers only as a summary.
 */
export function EventCountdown({ schedule }: { schedule: EventScheduleView }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!schedule.startsAt) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [schedule.startsAt]);

  const phase = phaseAt(schedule, now);
  if (phase.kind === "live" || phase.kind === "ended") {
    return (
      <div className="countdown-done" role="status">
        <span className="countdown-done-dot" aria-hidden="true" />
        {phase.kind === "live" ? "Acara sedang berlangsung" : "Acara telah selesai. Terima kasih sudah bermain bersama kami."}
      </div>
    );
  }
  const parts = phase.kind === "before" ? phase.parts : PLACEHOLDER;
  const summary = phase.kind === "before" ? `${Number(parts[0]?.[0])} hari ${Number(parts[1]?.[0])} jam lagi menuju hari H` : phase.kind === "tba" ? "Tanggal acara TBA" : "Menghitung waktu menuju hari H";
  return (
    <div className="countdown">
      <p className="sr-only">{summary}</p>
      <ol className="countdown-grid" aria-hidden="true">
        {parts.map(([value, label]) => (
          <li key={label} className="countdown-tile">
            <span className="countdown-value">{value}</span>
            <span className="countdown-label">{label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
