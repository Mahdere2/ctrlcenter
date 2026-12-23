"use client";

import { useEffect, useState } from "react";
import { buttonClasses } from "@/lib/buttons";
import { greetingFor, hourIn } from "@/lib/datetime";
import { useViewerZone } from "../PrefsProvider";
import { HEADING_FACE } from "@/lib/fonts";
import type { Mode } from "../prefs/themeApply";

// A miniature of the dashboard for the mode being edited (#328): the greeting
// with its accent mark and a section label, both in the heading font, an app
// card drawn with the real `glass-card` surface (so the design, tune and
// colors show as they will), a
// status dot, a primary and a ghost button, and text at each ink level. It
// paints with the live CSS variables — the builder previews the edited mode
// on the whole page — so it needs no props beyond the mode's name. Beside
// the tabs where there's room for it (ThemeEditor), and left out on a phone.
export function PreviewCard({ mode }: { mode: Mode }) {
  const greeting = useGreeting();
  return (
    <div
      aria-label={`Preview of the ${mode} theme`}
      className="rounded-lg border border-fg/10 p-3"
      style={{ background: "color-mix(in srgb, var(--background) 92%, transparent)" }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[10px] font-semibold tracking-[0.15em] text-ink-45 uppercase">
          Preview · {mode}
        </span>
        <span className="text-[10px] text-ink-40">live</span>
      </div>
      {/* The greeting and a section's name are headings on the dashboard,
          so here they're in the theme's heading font too (#823). */}
      <p className="mt-2 text-xl leading-tight font-bold tracking-tight text-fg" style={HEADING_FACE}>
        <span suppressHydrationWarning>{greeting}</span>
        <span className="gradient-text">!</span>
      </p>
      <p className="accent-label mt-2 text-[10px] font-semibold tracking-[0.2em] uppercase" style={HEADING_FACE}>
        Applications
      </p>
      <div className="glass-card mt-2 flex items-center gap-3 px-3 py-2.5">
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden>
          <span className="absolute inline-flex h-full w-full rounded-full bg-status-up/60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-status-up" />
        </span>
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-fg/5 ring-1 ring-fg/10"
          aria-hidden
        >
          <span
            className="h-4 w-4 rounded-sm"
            style={{
              backgroundImage: "linear-gradient(135deg, var(--accent-from), var(--accent-to))",
            }}
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-ink-90">Media Server</span>
          <span className="block truncate text-xs text-ink-55">Jellyfin</span>
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <span className={`${buttonClasses("primary", "sm")} pointer-events-none`}>Save</span>
        <span className={`${buttonClasses("ghost", "sm")} pointer-events-none`}>Cancel</span>
      </div>
      <p className="mt-2 text-xs leading-snug">
        <span className="text-ink-90">Primary text, </span>
        <span className="text-ink-60">secondary, </span>
        <span className="text-ink-40">and a hint.</span>
      </p>
    </div>
  );
}

// The greeting the home page gives at this hour in the viewer's zone (#911),
// where the preview said "Good evening" at any hour. Set after mount, as the
// home's own is, so the server's hour doesn't stay.
function useGreeting(): string {
  const { timezone } = useViewerZone();
  const [hour, setHour] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setHour(hourIn(new Date(), timezone));
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [timezone]);
  return hour === null ? "Hello" : greetingFor(hour);
}
