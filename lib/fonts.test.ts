import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { DEFAULT_FONT, FONTS, FONT_GROUPS, FONT_IDS, FONT_ROWS, fontById, isFontId } from "./fonts";
import { themeEntrySchema, themeSchema } from "./schema/theme";
import { sanitizeCustomTheme } from "./prefs";
import { themePaint, type PaintDefaults, type PaintIds } from "./theme-paint";
import { DENSITY_IDS, DESIGN_IDS, SCENE_IDS } from "./theme";
import { EM, SAMPLE, declaredFonts, facts, fingerprint, specimenFile } from "../scripts/font-specimens.mjs";

// A font is declared in five places (lib/fonts.ts says which). Each test
// here is one of them left out, or two that disagree.

const ROOT = process.cwd();
const read = (...parts: string[]) => fs.readFileSync(path.join(ROOT, ...parts), "utf8");
const declared = declaredFonts() as Map<string, { id: string; variable: string; files: { file: string; weight: number | null }[]; range: string | null; preload: boolean; onPage: boolean }>;

describe("the fonts a theme can pick (#823)", () => {
  it("keeps every id a saved theme may hold", () => {
    // In config.yaml, people's own looks and exported theme files since
    // 1.x: one renamed or dropped would turn their font into the default.
    for (const id of ["jakarta", "inter", "poppins", "nunito", "lora", "jetbrains", "outfit", "grotesk", "manrope", "rubik", "playfair", "quicksand"]) {
      expect(isFontId(id), id).toBe(true);
    }
    expect(new Set(FONT_IDS).size).toBe(FONT_IDS.length);
    expect(new Set(FONTS.map((f) => f.name)).size).toBe(FONTS.length);
    // An id is a class name, a CSS variable and a word in config.yaml.
    for (const id of FONT_IDS) expect(id).toMatch(/^[a-z]+$/);
    expect(fontById(DEFAULT_FONT).name).toBe("Plus Jakarta Sans");
  });

  it("puts every font in a group, by name within it", () => {
    expect(FONT_ROWS.flatMap((r) => r.fonts.map((f) => f.id)).sort()).toEqual([...FONT_IDS].sort());
    for (const row of FONT_ROWS) {
      expect(row.fonts.length, row.name).toBeGreaterThan(0);
      const names = row.fonts.map((f) => f.name);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    }
    expect(FONT_GROUPS.map((g) => g.id)).toEqual(["sans", "serif", "rounded", "mono", "display"]);
  });

  it("declares each one in app/fonts.ts, and no other", () => {
    expect([...declared.keys()].sort()).toEqual([...FONT_IDS].sort());
    for (const id of FONT_IDS) {
      const d = declared.get(id)!;
      expect(d.variable, id).toBe(id);
      expect(d.onPage, `${id} is in fontVariables`).toBe(true);
      expect(d.files.length, id).toBeGreaterThan(0);
      for (const f of d.files) expect(fs.existsSync(path.join(ROOT, f.file)), f.file).toBe(true);
      // The Latin file, upright; the variable one where the package is.
      for (const f of d.files) expect(f.file).toMatch(/-latin-(wght|\d00)-normal\.woff2$/);
    }
  });

  // #276: preloading every font had each page download faces it never drew.
  it("preloads the default face alone", () => {
    expect([...declared.values()].filter((d) => d.preload).map((d) => d.id)).toEqual([DEFAULT_FONT]);
  });

  it("gives each one its two classes in app/globals.css, and no other", () => {
    const css = read("app", "globals.css");
    const rules = [...css.matchAll(/^\.(font|heading)-([a-z]+) \{\n {2}--font-(sans|heading): var\(--font-([a-z]+)\);\n\}$/gm)];
    const of = (kind: string) => rules.filter((r) => r[1] === kind).map((r) => r[2]).sort();
    expect(of("heading")).toEqual([...FONT_IDS].sort());
    // The default is the :root token, with no class.
    expect(of("font")).toEqual(FONT_IDS.filter((id) => id !== DEFAULT_FONT).sort());
    for (const r of rules) {
      expect(r[4], r[0]).toBe(r[2]);
      expect(r[3], r[0]).toBe(r[1] === "font" ? "sans" : "heading");
    }
  });

  // CLAUDE.md, "Third-party licences": fonts under the SIL Open Font
  // License 1.1 or Apache 2.0, from a devDependency whose licence text the
  // notices carry.
  it("takes each from a Fontsource devDependency under an open font licence", () => {
    const dev = JSON.parse(read("package.json")).devDependencies as Record<string, string>;
    for (const d of declared.values()) {
      for (const f of d.files) {
        const pkg = f.file.match(/^node_modules\/(@fontsource(?:-variable)?\/[^/]+)\//)?.[1];
        expect(pkg, f.file).toBeTruthy();
        expect(dev[pkg!], pkg).toBeTruthy();
        const meta = JSON.parse(read("node_modules", pkg!, "package.json"));
        expect(["OFL-1.1", "Apache-2.0"], `${pkg} is under ${meta.license}`).toContain(meta.license);
        expect(fs.existsSync(path.join(ROOT, "node_modules", pkg!, "LICENSE")), `${pkg}/LICENSE`).toBe(true);
      }
    }
  });

  it("is in the site's reference by its id and its name, under its kind", () => {
    const page = read("site", "src", "content", "docs", "reference", "config.md");
    for (const row of FONT_ROWS) {
      const line = page.split("\n").find((l) => l.startsWith(`| ${row.name} |`));
      expect(line, row.name).toBe(`| ${row.name} | ${row.fonts.map((f) => `\`${f.id}\` (${f.name})`).join(", ")} |`);
    }
  });

  // Figures that share a width, capitals only, one weight, and the weights
  // app/fonts.ts declares: each read from the font's own files.
  it("says of each what its files do", async () => {
    const wrong = await Promise.all(FONTS.map(async (f) => (await facts(f, declared.get(f.id))).map((p: string) => `${f.name}: ${p}`)));
    expect(wrong.flat()).toEqual([]);
    // And the reference names the ones that lack letters it says they have.
    const reference = read("site", "src", "content", "docs", "reference", "config.md");
    for (const f of FONTS) expect(reference.includes(`${f.name} lacks`), f.name).toBe(!!f.lacks);
  });

  it("reads the notices' fonts from where they're declared", () => {
    expect(read("scripts", "notices.mjs")).toContain('path.join(ROOT, "app", "fonts.ts")');
    expect(read("app", "layout.tsx")).not.toContain("next/font");
  });

  // The picker draws each font from this file rather than fetch the font
  // (components/theme-builder/FontSpecimen.tsx). Drawn from a file that has
  // since changed, or missing one, it's stale.
  it("has a specimen of each, drawn from the font as installed", () => {
    const specimens = JSON.parse(read("components", "theme-builder", "fontSpecimens.json"));
    expect(specimens.em).toBe(EM);
    expect(specimens.sample).toBe(SAMPLE);
    expect(Object.keys(specimens.fonts).sort()).toEqual([...FONT_IDS].sort());
    const stale = FONTS.filter((f) => specimens.fonts[f.id].from !== fingerprint(specimenFile(declared.get(f.id)), f.name)).map((f) => f.name);
    expect(stale, "run `npm run fonts` to draw them again").toEqual([]);
    for (const f of FONTS) {
      const of = specimens.fonts[f.id];
      for (const [width, d] of [...of.name, of.sample]) {
        expect(width, f.id).toBeGreaterThan(0);
        expect(d, f.id).toMatch(/^M[-\d MLHVQCZmlhvqcz]+z$/);
      }
    }
  });
});

// Several copies of the app can meet one saved theme: a look synced to an
// account, an exported theme file, a config.yaml carried to an older
// release. An id a copy doesn't know is no choice at all, never an error.
describe("a font id this copy doesn't know", () => {
  const IDS: PaintIds = { design: DESIGN_IDS, scene: SCENE_IDS, font: FONT_IDS, density: DENSITY_IDS };
  const DT: PaintDefaults = { mode: "system", design: "glass", scene: "aurora", font: "lora", headingFont: "playfair", accentFrom: "#a78bfa", accentTo: "#22d3ee" };
  const storage = (entries: Record<string, unknown>) => {
    const map = new Map(Object.entries(entries).map(([k, v]) => [k, JSON.stringify(v)]));
    return { getItem: (k: string) => map.get(k) ?? null };
  };
  const colors = {
    dark: { background: "#000000", foreground: "#ffffff", accentFrom: "#a78bfa", accentTo: "#22d3ee" },
    light: { background: "#ffffff", foreground: "#000000", accentFrom: "#a78bfa", accentTo: "#22d3ee" },
  };

  it("is the default in the site's theme, and left out of a site theme", () => {
    const theme = themeSchema.parse({ font: "from-a-newer-release", fontLight: "nor-this", headingFont: "nor-this" });
    expect(theme.font).toBe(DEFAULT_FONT);
    expect(theme.fontLight).toBeUndefined();
    expect(theme.headingFont).toBeUndefined();
    const pack = themeEntrySchema.parse({ key: "mine", name: "Mine", font: "from-a-newer-release", headingFont: "nor-this", ...colors });
    expect(pack.font).toBeUndefined();
    expect(pack.headingFont).toBeUndefined();
  });

  it("is the site's font in a person's own look", () => {
    const stored = storage({ "ctrlcenter:font": { dark: "from-a-newer-release", light: "fraunces" }, "ctrlcenter:heading": { dark: "nor-this", light: "bebas" } });
    expect(themePaint.readStored(stored, DT, IDS, true)).toMatchObject({ font: "lora", headingFont: "playfair" });
    // And what it does know, beside it, holds.
    expect(themePaint.readStored(stored, DT, IDS, false)).toMatchObject({ font: "fraunces", headingFont: "bebas" });
  });

  it("is the default in an imported theme, which is still imported", () => {
    const t = sanitizeCustomTheme({ name: "Carried", font: "from-a-newer-release", fontLight: "oswald", headingFont: "nor-this", headingFontLight: "plexmono", ...colors });
    expect(t).toMatchObject({ name: "Carried", font: DEFAULT_FONT, fontLight: "oswald", headingFontLight: "plexmono" });
    expect(t?.headingFont).toBeUndefined();
  });

  it("takes every font it does know, in each of the three", () => {
    for (const id of FONT_IDS) {
      expect(themeSchema.parse({ font: id, headingFont: id }), id).toMatchObject({ font: id, headingFont: id });
      expect(themePaint.readStored(storage({ "ctrlcenter:font": { dark: id }, "ctrlcenter:heading": { dark: id } }), DT, IDS, true), id).toMatchObject({ font: id, headingFont: id });
      expect(sanitizeCustomTheme({ name: "T", font: id, headingFont: id, ...colors }), id).toMatchObject({ font: id, headingFont: id });
    }
  });
});
