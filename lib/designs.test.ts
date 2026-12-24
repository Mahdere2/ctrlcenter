import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { BASE_THEMES, DESIGN_GROUPS, DESIGN_ROWS, DESIGNS, SCENES, THEME_PACKS } from "./theme";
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
const read = new Map<string, Record<string, string>>();
const tokens = (id: string, mode: Mode) => {
  const known = read.get(`${id} ${mode}`) ?? {
    ...base,
    ...(id === "glass" ? {} : block(`.design-${id}`)),
    ...(mode === "light" && id !== "glass" ? block(`.theme-light.design-${id}`) : {}),
  };
  read.set(`${id} ${mode}`, known);
  return known;
};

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
// where it's under 4.5:1; and with something of the card's texture over it, or
// a scene's light behind it (#1273), worked out as the stylesheet does: the
// lift the words get, and what of the light the page's color under a card
// keeps back.
const wash = (vars: Record<string, string>) => Math.min(1, Number(vars["lit-most"]) / 0.28);
const under = (id: string, token: "surface-bg" | "surface-bg-hover", of = looks, texture?: string, scene = 0, glass = false) =>
  of.flatMap(({ name, mode, vars }) => {
    const own = tokens(id, mode);
    // A card set to Glass (#831) has part of the design's fill, with a tint
    // over it where that isn't see-through by itself.
    const part = glass ? Number(own["glass-share"]) : 1;
    const tinted = glass && own["glass-tint"] !== "transparent";
    const clear = 1 - part * (1 - Number(own["surface-clear"]));
    const ink = part * Number(own["fill-ink"]) + (tinted ? 0.05 : glass ? 0.03 : 0);
    const tint = part * (own["fill-lit"].includes("--wash") ? 0.29 * wash(vars) : Number(own["fill-lit"]));
    const [still, lit, most, worth] = ["ink-lift", "ink-lift-lit", "lit-most", "ink-worth"].map((k) => Number(vars[k]));
    const fillLit = tint + ink * worth;
    const through = scene * clear;
    const veil = through ? Math.max(0, 1 - Math.max(0, most - fillLit) / through) : 0;
    const share = Math.max(Math.min(1, (through + fillLit) / most), fillLit / most);
    const lift = Math.min(1, still + (lit - still) * share * (0.2 + 0.8 * share));
    const page = hex(vars.background);
    const ratios = [vars["scene-from"], vars["scene-to"]].map((light) => {
      const behind = over([...hex(light).slice(0, 3), scene * (1 - veil)] as Rgba, page);
      const [r, g, b, alpha] = color(own[token], vars);
      const fill = over([r, g, b, alpha * part], behind);
      const card = texture ?? tinted ? over(color(texture ?? own["glass-tint"], vars), fill) : fill;
      return contrast(card, over([...hex(vars.fg).slice(0, 3), 1 - 0.6 * (1 - lift)] as Rgba, card));
    });
    const ratio = Math.min(...ratios);
    return ratio < 4.5 ? [`${name} ${ratio.toFixed(2)}`] : [];
  });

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
    for (const { id } of DESIGNS) {
      expect(under(id, "surface-bg"), id).toEqual([]);
      expect(under(id, "surface-bg-hover"), `${id} under the pointer`).toEqual([]);
    }
    // And on a card with an accent of its own.
    for (const { id } of DESIGNS) {
      expect(under(id, "surface-bg", accented), id).toEqual([]);
      expect(under(id, "surface-bg-hover", accented), `${id} under the pointer`).toEqual([]);
    }
  });

  // On Glass, Moss's "62% humidity" was 3.65:1 where Aurora is brightest, and
  // Nebula's clouds or Horizon's sun behind a card took quiet text to 1.3:1.
  // Aurora is the default, so it's lifted for whole, with no veil under a card.
  it("leave it so over any scene, however bright (#1273)", () => {
    for (const { id } of DESIGNS) for (const light of [0.1, 0.2, 0.3, 0.6, 0.94]) expect(under(id, "surface-bg", looks, undefined, light), `${id} over ${light}`).toEqual([]);
  });

  it("leave it so on a card of its own set to Glass", () => {
    const tinted = DESIGNS.filter((d) => tokens(d.id, "dark")["glass-tint"] !== "transparent").map((d) => `.design-${d.id}`);
    const rule = /\n:root:is\(([^)]+)\) \.card-look\.look-fill-glass \{\n  --glass-ink: 0\.05;/.exec(css);
    expect(rule?.[1].split(", ").sort()).toEqual(tinted.sort());
    for (const { id } of DESIGNS) for (const light of [0, 0.2, 0.3, 0.6, 0.94]) expect(under(id, "surface-bg", looks, undefined, light, true), `${id} over ${light}`).toEqual([]);
  });

  // Aero's gloss, Frost's sheen and Gradient's wash, as strong as they are
  // where a card's first line stands.
  it("leave it so under a see-through card's own light", () => {
    const sheen = { aero: "color-mix(in srgb, var(--fg) 13%, transparent)", frost: "color-mix(in srgb, var(--fg) 7%, transparent)" };
    for (const light of [0, 0.2, 0.3, 0.94]) {
      for (const [id, texture] of Object.entries(sheen)) expect(under(id, "surface-bg", looks, texture, light), `${id} over ${light}`).toEqual([]);
      // Gradient's wash gives way (--wash) where a look's text can take less.
      const washed = looks.flatMap((l) => under("gradient", "surface-bg", [l], `color-mix(in srgb, var(--accent-from) ${28 * wash(l.vars)}%, transparent)`, light));
      expect(washed, `gradient over ${light}`).toEqual([]);
    }
  });

  // "Saved" and "Connected" were 4.17:1 on Envelope's light card, and 4.03:1 on
  // Halftone's (#1305).
  it("leave status words 4.5:1 on their fill in every palette and theme", () => {
    const low: string[] = [];
    for (const { id } of DESIGNS) {
      for (const { name, mode, vars } of looks) {
        const card = over(color(tokens(id, mode)["surface-bg"], vars), hex(vars.background));
        for (const kind of ["up", "down", "warning", "info"]) {
          const ratio = contrast(card, hex(vars[`status-${kind}-text`]));
          if (ratio < 4.5) low.push(`${id} ${name} ${kind} ${ratio.toFixed(2)}`);
        }
      }
    }
    expect(low).toEqual([]);
  });

  it("know how bright each scene is behind a card, and what lets it through", () => {
    for (const { id } of SCENES) {
      if (id === "aurora") continue;
      const rule = new RegExp(`\\n\\.scene-${id}(?:,\\n\\.scene-[a-z]+)* \\{\\n  --scene-on-dark: ([\\d.]+);\\n  --scene-on-light: ([\\d.]+);\\n\\}`).exec(css);
      expect(rule, `${id}: measure it with scripts/scene-light.mjs, and give it what that says in app/globals.css`).not.toBeNull();
    }
    for (const { id } of DESIGNS) {
      const alpha = color(tokens(id, "dark")["surface-bg"], looks[0].vars)[3];
      expect(Number(tokens(id, "dark")["surface-clear"]), id).toBeCloseTo(alpha > 0.15 ? 1 - alpha : 1, 5);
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
