"use client";

import type { CSSProperties } from "react";
import { packDesign, packScene, type ThemePack } from "@/lib/theme";
import { fontVar } from "@/lib/fonts";
import { themePaint } from "@/lib/theme-paint";
import { useLookPrefs } from "../PrefsProvider";
import type { Mode } from "../prefs/themeApply";
import { deepenForLight } from "../scenes/color";
import { PreviewCard } from "./PreviewCard";
import { scenePreview } from "./scenePreview";

// A pack rendered as the builder's preview card (#334), in its own design,
// scene, colors, tune, fonts and status colors for one mode, without touching
// the page: the resolver computes the same variables it paints on <html>,
// and they're set on a wrapper instead, with the design and mode classes the
// stylesheet keys its tokens on. The admin Themes tab shows every pack this
// way, so an edit is seen as visitors will see it. `fresh` is for a theme
// that becomes the site's own, clearing its heading font, as the first run's
// pick does.
export function PackPreview({ pack, mode, fresh = false }: { pack: ThemePack; mode: Mode; fresh?: boolean }) {
  const { defaultFontFor, defaultHeadingFontFor } = useLookPrefs();
  const dark = mode === "dark";
  const cs = dark ? pack.dark : pack.light;
  const paint = themePaint.computePaint({
    dark,
    background: cs.background,
    foreground: cs.foreground,
    accentFrom: cs.accentFrom,
    accentTo: cs.accentTo,
    tune: pack.tune ?? null,
    status: (dark ? pack.status : pack.statusLight ?? pack.status) ?? null,
  });
  const style: Record<string, string> = {};
  for (const [k, v] of Object.entries(paint.vars)) if (v !== null) style[k] = v;
  const from = dark ? cs.accentFrom : `rgb(${deepenForLight(cs.accentFrom)})`;
  const to = dark ? cs.accentTo : `rgb(${deepenForLight(cs.accentTo)})`;
  // Set here, not by the classes the page has on <html>: what's inside an
  // element with one of those follows the page's own fonts, or the stock
  // one. What the theme leaves out is the site's, as when it's put on, not
  // what the admin looking at it chose; without a heading font there either,
  // headings are in the text's.
  const text = pack.font ?? defaultFontFor(mode);
  const heading = pack.headingFont ?? (fresh ? null : defaultHeadingFontFor(mode)) ?? text;
  style["--font-sans"] = fontVar(text);
  style["--font-heading"] = fontVar(heading);
  const design = packDesign(pack, dark);
  const scene = packScene(pack, dark);
  const classes = [
    dark ? "" : "theme-light",
    design === "glass" ? "" : `design-${design}`,
    "overflow-hidden rounded-lg p-2 text-fg",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className={classes}
      style={{ ...(style as CSSProperties), background: scenePreview(scene, from, to), color: cs.foreground, fontFamily: "var(--font-sans), system-ui, sans-serif" }}
      data-testid="pack-preview"
    >
      <PreviewCard mode={mode} />
    </div>
  );
}
