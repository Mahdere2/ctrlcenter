"use client";

import type { CSSProperties } from "react";
import { useLookPrefs } from "@/components/PrefsProvider";
import { SampleIcon } from "@/components/theme-builder/IconFields";
import { scenePreview } from "@/components/theme-builder/scenePreview";
import { lookClass, lookParts } from "@/components/widgets/look";
import { HEADING_FACE } from "@/lib/fonts";
import { WIDGET_LABELS } from "@/lib/layout";
import type { WidgetInstance } from "@/lib/schema";

// What a card's own look does, as it's chosen (#1324): a small card like it,
// over the scene or the wallpaper of the look the page is in, dark or light.
// Beside a board the card itself shows it; on Admin → Boards & widgets there
// was nothing to see. A picture only: each choice says itself in words.
export default function CardLookPreview({ w, headingHidden = false }: { w: WidgetInstance; headingHidden?: boolean }) {
  const { surfaceIsLight, sceneFor, wallpaperFor } = useLookPrefs();
  const mode = surfaceIsLight ? "light" : "dark";
  const wallpaper = wallpaperFor(mode);
  const dim = `color-mix(in srgb, var(--background) ${wallpaper?.dim ?? 0}%, transparent)`;
  // A picker's swatch of a scene is stronger than the scene is behind a board,
  // most of all on a light page, and the words here are to be judged by it.
  const faint = (color: string) => `color-mix(in srgb, ${color} ${surfaceIsLight ? 28 : 45}%, var(--background))`;
  const behind: CSSProperties = {
    background: wallpaper
      ? `linear-gradient(${dim}, ${dim}), url("${wallpaper.src}") center / cover, var(--background)`
      : scenePreview(sceneFor(mode), faint("var(--scene-from)"), faint("var(--scene-to)")),
    backgroundOrigin: "border-box",
  };
  const heading = "title" in w && w.title.trim() ? w.title.trim() : WIDGET_LABELS[w.type];
  return (
    <div aria-hidden inert data-testid="look-preview" className="rounded-xl border border-fg/10 px-5 py-5 text-fg" style={behind}>
      <div className={`mx-auto max-w-sm ${lookClass(w.type, w)}`}>
        {lookParts(w.type, w).title && !headingHidden && (
          <p className="on-page mb-3">
            <span style={HEADING_FACE} className="card-title text-sm font-semibold tracking-[0.2em] [overflow-wrap:anywhere] text-ink-60 section-label">
              {heading}
            </span>
          </p>
        )}
        <Sample type={w.type} mode={mode} />
      </div>
    </div>
  );
}

// Something like what the card shows: words on the page, a grid of cards, or
// one card, with the figure an accent colors where it has one.
function Sample({ type, mode }: { type: WidgetInstance["type"]; mode: "dark" | "light" }) {
  switch (type) {
    case "greeting":
      return (
        <p style={HEADING_FACE} className="type-heading on-page-plain text-3xl font-bold tracking-tight">
          Good evening<span className="gradient-text">!</span>
        </p>
      );
    case "apps":
    case "bookmarks":
    case "favorites":
      return (
        <div className="grid grid-cols-2 gap-3">
          {([["Movies", "play"], ["Home", "house"]] as const).map(([name, icon]) => (
            <div key={name} className="glass-card flex min-w-0 items-center gap-3 px-3 py-3">
              <SampleIcon name={icon} mode={mode} className="[--glyph:20px] [--tile-radius:0.625rem] [--tile:2.125rem]" />
              <span className="truncate text-sm font-semibold text-ink-90">{name}</span>
            </div>
          ))}
        </div>
      );
    case "clock":
      return <One lead="7:45" big rest="Friday, the 25th" />;
    case "weather":
      return <One lead="72°" big rest="Clear until this evening" />;
    case "headerCard":
      return <One lead="72° · 7:45" big rest="Clear until this evening" />;
    case "integration":
      return <One lead="Downloads" rest="3 files, 42 minutes left" />;
    default:
      return <One rest="Saturday at seven" title="Dinner with friends" />;
  }
}

function One({ lead, big = false, title, rest }: { lead?: string; big?: boolean; title?: string; rest: string }) {
  return (
    <div className="glass-card px-5 py-4">
      {lead && <p className={`card-lead font-semibold ${big ? "text-2xl leading-tight tabular-nums" : "text-sm text-ink-90"}`}>{lead}</p>}
      {title && <p className="text-sm font-semibold text-ink-90">{title}</p>}
      <p className="text-sm text-ink-60">{rest}</p>
    </div>
  );
}
