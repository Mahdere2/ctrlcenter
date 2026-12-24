"use client";

import { useId, type CSSProperties } from "react";
import { DENSITIES, packDesign, packFont, packHeadingFont, packScene, packTypography, type ThemePack } from "@/lib/theme";
import { displayFontVar, fontVar } from "@/lib/fonts";
import { themePaint, typeScope } from "@/lib/theme-paint";
import { useLookPrefs } from "../PrefsProvider";
import type { Mode } from "../prefs/themeApply";
import IconTones from "../IconTones";
import { deepenForLight } from "../scenes/color";
import { PreviewCard } from "./PreviewCard";
import { scenePreview } from "./scenePreview";

// A pack rendered as the builder's preview card (#334), in its own design,
// scene, colors, tune, fonts, type settings (#824), density (#1297), icons (#832) and
// status colors for one mode, light mode's own fonts and type where it has them (#1265),
// without touching the page: the resolver computes the same variables it paints on <html>,
// and they're set on a wrapper instead, with the design and mode classes the
// stylesheet keys its tokens on. The admin Themes tab shows every pack this
// way, so an edit is seen as visitors will see it. `fresh` is for a theme
// that becomes the site's own, clearing its heading font, as the first run's
// pick does.
export function PackPreview({ pack, mode, fresh = false }: { pack: ThemePack; mode: Mode; fresh?: boolean }) {
  const { ownFontFor, ownHeadingFontFor, ownTypographyFor, ownDensityFor, ownIconsFor } = useLookPrefs();
  const tones = useId().replace(/[^\w-]/g, "");
  const dark = mode === "dark";
  const cs = dark ? pack.dark : pack.light;
  // How it draws icons (#832): the site's own where it has none.
  const icons = pack.icons ?? ownIconsFor(mode);
  const paint = themePaint.computePaint({
    dark,
    icons,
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
  // one. What the theme leaves out is the site's own (#1289), as when it's put on, not
  // what the admin looking at it chose; without a heading font there either,
  // headings are in the text's.
  const text = packFont(pack, dark) ?? ownFontFor(mode);
  const heading = packHeadingFont(pack, dark) ?? (fresh ? null : ownHeadingFontFor(mode));
  style["--font-sans"] = fontVar(text);
  style["--font-heading"] = heading ? displayFontVar(heading) : fontVar(text);
  // And its type settings, the same way: the site's where it has none.
  const type = typeScope(packTypography(pack, dark) ?? (fresh ? null : ownTypographyFor(mode)));
  Object.assign(style, type.style);
  // And its density (#1297), which the page's own is set on <html>.
  const density = pack.density ?? ownDensityFor(mode);
  style["--spacing"] = `${0.25 * (DENSITIES.find((d) => d.id === density)?.factor ?? 1)}rem`;
  const design = packDesign(pack, dark);
  const scene = packScene(pack, dark);
  const classes = [
    `theme-${mode}`,
    "design-preview",
    design === "glass" ? "" : `design-${design}`,
    // What its scene puts behind a card (#1273), as the page's class says it.
    scene === "aurora" ? "" : `scene-${scene}`,
    "type-scope overflow-hidden rounded-lg p-2 text-fg",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className={classes}
      style={{ ...(style as CSSProperties), background: scenePreview(scene, from, to), color: cs.foreground, fontFamily: "var(--font-sans), system-ui, sans-serif" }}
      data-testid="pack-preview"
      {...type.attrs}
    >
      <IconTones id={tones} mode={mode} />
      <PreviewCard mode={mode} icons={icons} tones={tones} />
    </div>
  );
}
