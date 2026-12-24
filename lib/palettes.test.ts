import { describe, it, expect } from "vitest";
import { hexToOklch } from "./color";
import { FONTS } from "./fonts";
import { themePaint } from "./theme-paint";
import {
  BASE_THEMES,
  BUNDLED_BACKGROUNDS,
  DEFAULT_SEMANTIC,
  DESIGNS,
  PALETTE_GROUPS,
  PALETTE_ROWS,
  SCENES,
  SEMANTIC_KEYS,
  THEME_PACKS,
  colorSetsEqual,
  type ColorSet,
} from "./theme";

const { contrast, accentInk, hexToRgb, inkLift, deepenForLight } = themePaint;
const MODES = ["dark", "light"] as const;
type Mode = (typeof MODES)[number];

// The palettes of #835, held to more than the 21 before them, which people
// wear and so keep their colors. lib/theme-paint.test.ts holds all of them,
// and the themes, to AA for ink and for the accent button. Any palette
// added later belongs here too, so the list is of the first ones.
const FIRST = new Set(
  "Mono Stone Crimson Terracotta Ember Sand Harvest Citrus Forest Moss Neon_Night Shoal Aqua Cobalt Fjord Midnight Indigo Grape Nightshade Pastel Blush"
    .split(" ")
    .map((n) => n.replace("_", " "))
);
const ADDED = BASE_THEMES.filter((p) => !FIRST.has(p.name));
const sides = ADDED.flatMap((p) => MODES.map((mode) => ({ name: `${p.name} ${mode}`, mode, ...p[mode] })));

// `fg` over `bg` at `alpha`: a card's fill, 4% on Glass and 10% at the
// heaviest (inkLift's stand-in).
const over = (bg: string, fg: string, alpha: number) => {
  const [a, b] = [hexToRgb(bg)!, hexToRgb(fg)!];
  return "#" + a.map((v, i) => Math.round(v * (1 - alpha) + b[i] * alpha).toString(16).padStart(2, "0")).join("");
};

// How far apart two colors look: the straight line between them in OKLab.
const apart = (a: string, b: string) => {
  const [p, q] = [a, b].map((hex) => {
    const { l, c, h } = hexToOklch(hex);
    const rad = (h * Math.PI) / 180;
    return [l, c * Math.cos(rad), c * Math.sin(rad)];
  });
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

// How far apart two palettes' tiles look in a mode: the background counts
// for three, since it's most of the tile.
const tilesApart = (a: ColorSet, b: ColorSet) =>
  Math.hypot(3 * apart(a.background, b.background), apart(a.accentFrom, b.accentFrom), apart(a.accentTo, b.accentTo));

const under = (min: number, measure: (s: (typeof sides)[number]) => number, of = sides) =>
  of.filter((s) => !(measure(s) >= min)).map((s) => `${s.name} ${measure(s).toFixed(2)}`);

describe("the palettes (#835)", () => {
  it("adds fifteen to the first 21, each in a group, every group with some", () => {
    expect(ADDED).toHaveLength(15);
    expect(BASE_THEMES).toHaveLength(36);
    expect(PALETTE_ROWS.map((r) => r.id)).toEqual(PALETTE_GROUPS.map((g) => g.id));
    expect(PALETTE_ROWS.every((r) => r.palettes.length > 1)).toBe(true);
    expect(PALETTE_ROWS.flatMap((r) => r.palettes)).toHaveLength(BASE_THEMES.length);
    // The office looks are built on these (#826).
    expect(ADDED.filter((p) => p.group === "muted").length).toBeGreaterThanOrEqual(5);
    expect(ADDED.filter((p) => p.group === "contrast")).toHaveLength(2);
  });

  it("names each in one or two short words that name nothing else in the builder", () => {
    const names = BASE_THEMES.map((p) => p.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    const taken = new Set([...THEME_PACKS, ...DESIGNS, ...SCENES, ...FONTS, ...BUNDLED_BACKGROUNDS].map((x) => x.name.toLowerCase()));
    expect(names.filter((n) => taken.has(n))).toEqual([]);
    for (const p of BASE_THEMES) expect(p.name).toMatch(/^[A-Z][a-z]{2,10}( [A-Z][a-z]{2,10})?$/);
  });

  it("gives no two the same colors, which a worn look is matched by", () => {
    for (const [i, a] of BASE_THEMES.entries())
      for (const b of BASE_THEMES.slice(i + 1))
        for (const mode of MODES) expect(colorSetsEqual(a[mode], b[mode]), `${a.name} and ${b.name}, ${mode}`).toBe(false);
  });

  // With a Solid accent a palette goes on in its first color alone (#937),
  // and is known by that.
  it("gives no two the same with a solid accent either", () => {
    const solid = (cs: ColorSet) => ({ ...cs, accentTo: cs.accentFrom });
    for (const mode of MODES)
      for (const [i, a] of BASE_THEMES.entries()) for (const b of BASE_THEMES.slice(i + 1)) expect(colorSetsEqual(solid(a[mode]), solid(b[mode])), `${a.name} and ${b.name}, ${mode}`).toBe(false);
  });

  it("reads at 7:1 on the heaviest card", () => {
    expect(under(7, (s) => contrast(over(s.background, s.foreground, 0.1), s.foreground))).toEqual([]);
  });

  it("has an accent that reads as text on a card, and as a button under its ink", () => {
    expect(under(4.5, (s) => contrast(over(s.background, s.foreground, 0.1), s.accentFrom))).toEqual([]);
    expect(under(4.5, (s) => contrast(accentInk(s.accentFrom), s.accentFrom))).toEqual([]);
  });

  it("has both accents show as a control's edge, and as the scene's colors", () => {
    expect(under(3, (s) => Math.min(contrast(s.background, s.accentFrom), contrast(s.background, s.accentTo)))).toEqual([]);
    const deep = (hex: string) => "#" + deepenForLight(hex).split(", ").map((v) => (+v).toString(16).padStart(2, "0")).join("");
    expect(under(3, (s) => Math.min(contrast(s.background, deep(s.accentFrom)), contrast(s.background, deep(s.accentTo))), sides.filter((s) => s.mode === "light"))).toEqual([]);
  });

  it("keeps the status colors readable on the page, and on a Glass card", () => {
    const status = (mode: Mode, on: string) => Math.min(...SEMANTIC_KEYS.map((k) => contrast(DEFAULT_SEMANTIC[mode][k], on)));
    expect(under(4.5, (s) => status(s.mode, s.background))).toEqual([]);
    const card = (s: ColorSet) => over(s.background, s.foreground, 0.04);
    expect(under(4.5, (s) => status(s.mode, card(s)), sides.filter((s) => s.mode === "dark"))).toEqual([]);
    // In light, the green for "up" is a little under 4.5:1 on a Glass card in
    // the stock look (4.35) and most of the first 21, and so in some of these
    // (#1273). None goes under 4.2.
    expect(under(4.2, (s) => status(s.mode, card(s)), sides.filter((s) => s.mode === "light"))).toEqual([]);
  });

  it("has no accent that could be taken for a status", () => {
    const nearest = (s: (typeof sides)[number]) =>
      Math.min(...SEMANTIC_KEYS.flatMap((k) => [apart(DEFAULT_SEMANTIC[s.mode][k], s.accentFrom), apart(DEFAULT_SEMANTIC[s.mode][k], s.accentTo)]));
    expect(under(0.07, nearest)).toEqual([]);
  });

  it("makes high contrast plain: black and white, with the quiet text at 7:1 too", () => {
    const high = sides.filter((s) => PALETTE_ROWS.find((r) => r.id === "contrast")!.palettes.some((p) => s.name.startsWith(p.name)));
    expect(high).toHaveLength(4);
    expect(under(20.9, (s) => contrast(s.background, s.foreground), high)).toEqual([]);
    expect(under(7, (s) => Math.min(contrast(s.background, s.accentFrom), contrast(s.background, s.accentTo)), high)).toEqual([]);
    expect(
      under(
        7,
        (s) => {
          const card = over(s.background, s.foreground, 0.1);
          // text-ink-40, as lib/theme-paint.test.ts works it out.
          const alpha = 1 - 0.6 * (1 - inkLift(s.background, s.foreground, s.mode === "dark"));
          return contrast(card, over(card, s.foreground, alpha));
        },
        high
      )
    ).toEqual([]);
  });

  // The try-out of #919 found Nightshade and Pastel alike in light (#937):
  // 0.105 by this measure. Every new one is further than that from every
  // other, old or new, in both modes.
  it("tells each apart from every other, in both modes", () => {
    const pair = (n: string) => BASE_THEMES.find((p) => p.name === n)!.light;
    const alike = tilesApart(pair("Nightshade"), pair("Pastel"));
    expect(alike).toBeCloseTo(0.105, 2);
    const close = ADDED.flatMap((p) =>
      MODES.flatMap((mode) =>
        BASE_THEMES.filter((o) => o !== p)
          .map((o) => ({ pair: `${p.name} and ${o.name}, ${mode}`, d: tilesApart(p[mode], o[mode]) }))
          .filter(({ d }) => d < (mode === "dark" ? 0.16 : 0.12))
          .map(({ pair, d }) => `${pair} ${d.toFixed(3)}`)
      )
    );
    expect(close).toEqual([]);
  });
});
