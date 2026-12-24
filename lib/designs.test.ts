import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { BASE_THEMES, DESIGN_GROUPS, DESIGN_ROWS, DESIGNS, THEME_PACKS } from "./theme";
import { makeThemePaint } from "./theme-paint";
import { GROUP_COLORS } from "./schema/groups";

// The card designs (#834): their groups in the picker, and that quiet text
// reads on every one of them, in every palette and theme.
const css = readFileSync("app/globals.css", "utf8");
const MODES = ["dark", "light"] as const;
type Mode = (typeof MODES)[number];

// A design's tokens in a mode, as written: the defaults, its own, and its
// light mode's over them.
const block = (selector: string) => {
  const out: Record<string, string> = {};
  for (let at = css.indexOf(`\n${selector},\n`); at !== -1; at = css.indexOf(`\n${selector},\n`, at + 1)) {
    const body = css.slice(css.indexOf("{", at), css.indexOf("\n}", at)).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, k, v] of body.matchAll(/--([a-z-]+):\s*([^;]+);/g)) out[k] = v.replace(/\s+/g, " ").trim();
  }
  return out;
};
const base = block(":root");
const tokens = (id: string, mode: Mode) => ({
  ...base,
  ...(id === "glass" ? {} : block(`.design-${id}`)),
  ...(mode === "light" && id !== "glass" ? block(`.theme-light.design-${id}`) : {}),
});

// Split at a list's own commas, not those inside brackets.
const commas = (list: string) => {
  let depth = 0;
  const out = [""];
  for (const c of list) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) out.push("");
    else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim());
};

const paint = makeThemePaint();
type Rgba = [number, number, number, number];
// A look's own colors: `#rrggbb`, or `rgb(…)` where it was deepened.
const hex = (s: string): Rgba => [...((s.match(/^rgb\((.*)\)$/)?.[1].split(",").map(Number) ?? paint.hexToRgb(s)) as [number, number, number]), 1];
// The colors a fill is written in: a variable, a word, and color-mix in sRGB,
// one inside another.
function color(text: string, vars: Record<string, string>): Rgba {
  if (text === "white") return [255, 255, 255, 1];
  if (text === "black") return [0, 0, 0, 1];
  if (text === "transparent") return [0, 0, 0, 0];
  if (text === "rgb(var(--shadow-tint))") return [...(vars["shadow-tint"].split(",").map(Number) as [number, number, number]), 1];
  const rgba = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(text);
  if (rgba) return rgba.slice(1).map(Number) as Rgba;
  const named = /^var\(--([a-z-]+)\)$/.exec(text)?.[1];
  if (named) return hex(vars[named]);
  const [how, ...parts] = commas(/^color-mix\((.*)\)$/.exec(text)?.[1] ?? "");
  if (how !== "in srgb" || parts.length !== 2) throw new Error(`a fill this test can't read: ${text}`);
  const share = parts.map((p) => /^(.*?) ([\d.]+)%$/.exec(p));
  const p = share[0] ? Number(share[0][2]) / 100 : 1 - Number(share[1]![2]) / 100;
  const [a, b] = parts.map((part, i) => color(share[i]?.[1] ?? part, vars));
  const alpha = a[3] * p + b[3] * (1 - p);
  return [0, 1, 2].map((i) => (alpha ? (a[i] * a[3] * p + b[i] * b[3] * (1 - p)) / alpha : 0)).concat(alpha) as Rgba;
}
const over = (top: Rgba, under: Rgba): Rgba => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) as Rgba;
const light = (c: Rgba) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgba, b: Rgba) => {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const looks = [...THEME_PACKS, ...BASE_THEMES].flatMap((l) =>
  MODES.map((mode) => {
    const vars = paint.computePaint({ ...l[mode], dark: mode === "dark", design: "glass", scene: "none", font: "jakarta" }).vars;
    const own = Object.fromEntries(Object.entries(vars).flatMap(([k, v]) => (v === null ? [] : [[k.slice(2), String(v)]])));
    return { name: `${l.name} ${mode}`, mode, vars: { ...own, "shadow-tint": mode === "dark" ? "0, 0, 0" : "30, 41, 59" } as Record<string, string> };
  })
);

// The same with each accent a card can have of its own (#831).
const accented = looks.flatMap((look) => {
  const from = css.indexOf(look.mode === "dark" ? "\n:root,\n.theme-dark {" : "\n.theme-light {\n  --status-up");
  return GROUP_COLORS.map((c) => {
    const accent = new RegExp(`--group-${c}: (#[0-9a-f]{6});`).exec(css.slice(from))![1];
    return { ...look, name: `${look.name}, ${c} card`, vars: { ...look.vars, "accent-from": accent, "scene-from": accent } };
  });
});

// How `text-ink-40`, the quietest text in use, reads on a card, in the looks
// where it's under 4.5:1; and with something of the card's texture over it.
const under = (id: string, token: "surface-bg" | "surface-bg-hover", of = looks, texture?: string) =>
  of.flatMap(({ name, mode, vars }) => {
    const fill = over(color(tokens(id, mode)[token], vars), hex(vars.background));
    const card = texture ? over(color(texture, vars), fill) : fill;
    const alpha = 1 - 0.6 * (1 - Number(vars["ink-lift"]));
    const ratio = contrast(card, over([...hex(vars.fg).slice(0, 3), alpha] as Rgba, card));
    return ratio < 4.5 ? [`${name} ${ratio.toFixed(2)}`] : [];
  });

// The twelve drawn or redrawn in #834.
const NEW = ["poster", "press", "frame", "corners", "bevel", "stack", "leaf", "metal", "paper", "minimal", "clay", "emboss"];

describe("the card designs (#834)", () => {
  it("are each in a group of the picker, every group with some", () => {
    expect(DESIGN_ROWS.map((r) => r.id)).toEqual(DESIGN_GROUPS.map((g) => g.id));
    expect(DESIGN_ROWS.every((r) => r.designs.length > 1)).toBe(true);
    expect(DESIGN_ROWS.flatMap((r) => r.designs)).toEqual(DESIGNS);
    expect(DESIGNS[0].id).toBe("glass");
  });

  // Bevel, Metal, Poster, Leaf and Clay were each drawn darker or stronger
  // first, and quiet text fell as low as 3.2:1 on them.
  it("leave quiet text 4.5:1 on their fill in every palette and theme", () => {
    // Frost's and Carve's are heavier than the rest, from before (#1273).
    for (const { id } of DESIGNS.filter((d) => d.id !== "frost" && d.id !== "carve")) {
      expect(under(id, "surface-bg"), id).toEqual([]);
    }
    // Under the pointer too, and on a card with an accent of its own.
    for (const id of NEW) {
      expect(under(id, "surface-bg-hover"), id).toEqual([]);
      expect(under(id, "surface-bg", accented), id).toEqual([]);
      expect(under(id, "surface-bg-hover", accented), id).toEqual([]);
    }
  });

  // Their fill is as light, or on a light page as dark, as the words allow, so
  // a texture may only take it the other way.
  it("leave it so where Metal's bands and Paper's lines lie over it", () => {
    for (const [id, mode] of [["metal", "dark"], ["metal", "light"], ["paper", "dark"]] as const) {
      const drawn = tokens(id, mode)["surface-bg-image"].replace(/calc\(([\d.]+) \* var\(--fill-share\)\)/g, "$1").match(/rgba\([^)]*\)/g)!;
      expect(drawn.length, id).toBeGreaterThan(1);
      for (const c of drawn) for (const token of ["surface-bg", "surface-bg-hover"] as const) expect(under(id, token, looks.filter((l) => l.mode === mode), c), `${id} ${mode} ${c}`).toEqual([]);
    }
  });

  // A pointer over a Poster card with no border changed nothing at all.
  it("change their fill under the pointer", () => {
    for (const { id } of DESIGNS) for (const mode of MODES) expect(tokens(id, mode)["surface-bg-hover"], `${id} ${mode}`).not.toBe(tokens(id, mode)["surface-bg"]);
  });

  it("say how each picture of a texture lies, one value for each", () => {
    for (const { id } of DESIGNS) {
      for (const mode of MODES) {
        const own = tokens(id, mode);
        const pictures = commas(own["surface-bg-image"]).length;
        for (const token of ["surface-bg-size", "surface-bg-position", "surface-bg-repeat"]) {
          const given = commas(own[token]);
          // The default is the under-layer's own, so it can stand for any number.
          if (own[token] !== base[token]) expect(given.length, `${id} ${mode} ${token}`).toBe(pictures);
        }
        // Card opacity takes a texture away with the fill, every picture of it.
        if (own["surface-bg-image"] !== "none") for (const picture of commas(own["surface-bg-image"])) expect(picture, `${id} ${mode}`).toContain("var(--fill-share)");
      }
    }
  });
});
