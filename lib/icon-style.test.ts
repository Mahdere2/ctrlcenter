import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ICON_SHAPES, ICON_SIZES, iconsEqual, iconsSummary, normalizeIcons, sanitizeIcons, withIcons } from "./icon-style";
import { iconScope, themePaint } from "./theme-paint";

const base = { dark: true, background: null, foreground: null, accentFrom: "#a78bfa", accentTo: "#22d3ee" };
const css = readFileSync(join(__dirname, "..", "app", "globals.css"), "utf8");
const tones = readFileSync(join(__dirname, "..", "components", "IconTones.tsx"), "utf8");

describe("icon styles (#832)", () => {
  it("keep only what isn't as the app draws them, and only what this build knows", () => {
    expect(normalizeIcons({ color: "mono", shape: "circle", size: "large" })).toEqual({ color: "mono", shape: "circle", size: "large" });
    expect(normalizeIcons({ color: "original", size: "standard" })).toEqual({});
    // Nothing behind them is a choice: an app's card has a tile otherwise.
    expect(normalizeIcons({ shape: "none" })).toEqual({ shape: "none" });
    expect(normalizeIcons({ color: "sepia", shape: "star", size: "huge" })).toEqual({});
    for (const junk of [null, undefined, "mono", 3, []]) expect(normalizeIcons(junk)).toEqual({});
    expect(sanitizeIcons({ color: "original" })).toBeNull();
    expect(sanitizeIcons({ size: "small" })).toEqual({ size: "small" });
  });

  it("compare by what they set, and change a part at a time", () => {
    expect(iconsEqual(null, { color: "original", size: "standard" })).toBe(true);
    expect(iconsEqual({ shape: "none" }, undefined)).toBe(false);
    expect(iconsEqual({ color: "mono", size: "large" }, { size: "large", color: "mono" })).toBe(true);
    expect(withIcons(null, { color: "accent" })).toEqual({ color: "accent" });
    expect(withIcons({ color: "accent", shape: "circle" }, { shape: undefined })).toEqual({ color: "accent" });
    expect(withIcons({ color: "accent" }, { color: "original" })).toBeNull();
  });

  it("are named in a few words", () => {
    expect(iconsSummary({ color: "mono", shape: "circle", size: "large" })).toEqual(["Mono icons", "In a circle", "Large icons"]);
    expect(iconsSummary({ shape: "none" })).toEqual(["Nothing behind them"]);
    expect(iconsSummary({})).toEqual([]);
  });

  it("are painted as attributes and tokens, and nothing when they're as the app draws them", () => {
    const plain = themePaint.computePaint({ ...base, icons: {} });
    for (const k of ["--icon-scale", "--icon-shaped", "--icon-bare", "--icon-radius", "--icon-mask"]) expect(plain.vars[k]).toBeNull();
    expect(plain.attrs["data-icon-color"]).toBeNull();
    const { vars, attrs } = themePaint.computePaint({ ...base, icons: { color: "accent", shape: "squircle", size: "small" } });
    expect(attrs).toMatchObject({ "data-icon-color": "accent" });
    expect(vars).toMatchObject({ "--icon-scale": "0.8", "--icon-shaped": "1", "--icon-bare": null, "--icon-mask": "var(--squircle)" });
    expect(themePaint.computePaint({ ...base, icons: { shape: "none" } }).vars).toMatchObject({ "--icon-shaped": null, "--icon-bare": "1", "--icon-radius": null });
    // What a hand or a newer copy could have left there paints as nothing.
    const odd = themePaint.computePaint({ ...base, icons: { color: "constructor", shape: "toString", size: "__proto__" } });
    expect(odd.attrs["data-icon-color"]).toBeNull();
    expect([odd.vars["--icon-shaped"], odd.vars["--icon-scale"]]).toEqual([null, null]);
  });

  // An accent can be any color: a pale one was lost on a light page.
  it("have two tones that read on a card and in a shape, whatever the accent", () => {
    const { contrast, blend } = themePaint;
    const looks = [
      { dark: true, background: "#06070d", foreground: "#f4f4f6" },
      { dark: false, background: "#eceef3", foreground: "#181b24" },
      { dark: false, background: "#ffffff", foreground: "#000000" },
      { dark: true, background: "#2b3140", foreground: "#d5dae3" },
    ];
    for (const look of looks)
      for (const accentFrom of ["#a78bfa", "#fde047", "#1e3a8a", "#ffffff", "#000000", "#ef4444", "#7dd3fc"])
        for (const color of ["mono", "accent"])
          for (const shape of ["circle", undefined]) {
            const { vars } = themePaint.computePaint({ ...look, accentFrom, accentTo: accentFrom, icons: { color, shape } });
            const card = blend(look.background, look.foreground, 0.1);
            const on = shape ? blend(card, accentFrom, 0.22) : card;
            const where = `${accentFrom} ${color} ${shape} on ${look.background}`;
            const strong = contrast(on, vars["--icon-tone"]!);
            const soft = contrast(on, vars["--icon-tone-soft"]!);
            // Or the ink's own, on a look whose text doesn't reach it.
            expect(strong, where).toBeGreaterThan(Math.min(8.8, contrast(on, look.foreground) - 0.01));
            expect(soft, where).toBeGreaterThan(2.9);
            // And apart enough for an icon's parts to be told from each other.
            expect(strong / soft, where).toBeGreaterThan(Math.min(2.8, contrast(on, look.foreground) / (contrast(look.background, look.foreground) > 20.9 ? 4.7 : 3.1)));
          }
    expect(themePaint.computePaint({ ...base, icons: { shape: "circle" } }).vars["--icon-tone"]).toBeNull();
  });

  // A card's own accent (#831) isn't measured on the page: its two tones are
  // the stylesheet's, so they're measured here. An icon that's all white on
  // a light page, or all black on a dark one, is drawn in the quieter alone.
  it("have two tones that read in the accent a card can have of its own, on a card and in a shape", () => {
    const { contrast, blend } = themePaint;
    const mixes = [...css.matchAll(/--tone-soft: color-mix\(in srgb, var\(--tone\) calc\((\d+)% \+ (\d+)% \* var\(--icon-shaped, 0\)\)/g)].map((m) => [Number(m[1]) / 100, Number(m[2]) / 100]);
    expect(mixes).toHaveLength(2);
    const kept = /--tone-strong: color-mix\(in srgb, var\(--tone\) calc\((\d+)% - (\d+)% \* var\(--icon-shaped, 0\)\), var\(--fg\)\)/.exec(css)!.slice(1).map((n) => Number(n) / 100);
    for (const accent of ["violet", "sky", "emerald", "amber", "rose"]) {
      const colors = [...css.matchAll(new RegExp(`^  --group-${accent}: (#[0-9a-f]{6});`, "gm"))].map((m) => m[1]);
      expect(colors, accent).toHaveLength(2);
      [
        { background: "#06070d", foreground: "#f4f4f6" },
        { background: "#eceef3", foreground: "#181b24" },
      ].forEach(({ background, foreground }, i) => {
        const card = blend(background, foreground, 0.1);
        for (const shaped of [0, 1]) {
          const on = shaped ? blend(card, colors[i], 0.22) : card;
          const soft = blend(background, colors[i], mixes[i][0] + mixes[i][1] * shaped);
          const strong = blend(foreground, colors[i], kept[0] - kept[1] * shaped);
          const where = `${accent} ${shaped ? "in a shape" : "on a card"} on ${background}`;
          expect(contrast(on, soft), where).toBeGreaterThanOrEqual(3);
          expect(contrast(on, strong), where).toBeGreaterThanOrEqual(4.5);
          expect(contrast(on, strong) / contrast(on, soft), where).toBeGreaterThan(1.75);
        }
      });
    }
  });

  // The mix is for a card's accent alone: the theme's tones are measured.
  it("leave a theme's own two as they were measured", () => {
    const theme = /\.icon-tones \.tone-theme \{([^}]*)\}/.exec(css)![1];
    expect(theme).toContain("--tone: var(--icon-tone, var(--fg));");
    expect(theme).toContain("--tone-strong: var(--tone);");
    expect(theme).toContain("--tone-soft: var(--icon-tone-soft, var(--fg));");
  });

  // The resolver is one self-contained function, so it has its own copy.
  it("have the same sizes and shapes in the resolver as in the list", () => {
    for (const { id, factor } of ICON_SIZES)
      expect(themePaint.computePaint({ ...base, icons: { size: id } }).vars["--icon-scale"]).toBe(factor === 1 ? null : String(factor));
    for (const { id } of ICON_SHAPES) {
      const { vars } = themePaint.computePaint({ ...base, icons: { shape: id } });
      expect(vars["--icon-shaped"] === "1").toBe(id !== "none");
      expect(vars["--icon-bare"] === "1").toBe(id === "none");
    }
  });

  it("say every token in a preview, so the page's own style stays out of it", () => {
    expect(iconScope(null)).toEqual({ "--icon-shaped": "0", "--icon-bare": "0", "--icon-radius": "initial", "--icon-mask": "none", "--icon-scale": "1" });
    expect(iconScope({ shape: "circle", size: "large" })).toMatchObject({ "--icon-shaped": "1", "--icon-radius": "50%", "--icon-scale": "1.25" });
  });

  // A filter the stylesheet names that isn't on the page draws no icon at all.
  it("have a filter on the page for each one the stylesheet uses, and a tone for each filter", () => {
    const used = new Set([...css.matchAll(/filter: var\(--icon-range\) url\("#icon-([\w-]+)"\)/g)].map((m) => m[1]));
    expect(used.size).toBe(7);
    for (const t of used) {
      expect(tones).toContain(`"${t}"`);
      expect(css).toContain(`.icon-tones .tone-${t} {`);
    }
  });

  // The thin edge of an icon that hardly shows (#1328) goes with it into a
  // theme's shape, and stays with nothing behind it (#1330): only an icon
  // drawn in one color has none.
  it("keep the edge of an icon that hardly shows, but for one drawn in a color", () => {
    for (const [, rule] of css.matchAll(/\.app-icon\[data-faint\][^{]*\{([^}]*)\}/g)) expect(rule).not.toMatch(/--icon-(shaped|bare)/);
    // Both filters are on the same image: the color's is the later rule, and
    // at least as specific.
    expect(css.lastIndexOf(".app-icon[data-faint]")).toBeLessThan(css.indexOf("[data-icon-color] :is(.icon-tile > "));
  });
});
