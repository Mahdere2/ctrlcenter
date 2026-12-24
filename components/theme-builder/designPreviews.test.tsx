import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { DESIGNS, THEME_PACKS } from "@/lib/theme";
import { ThemeTile } from "./ThemeTile";

// A picture of a design wears it as a class, on a page in any other. What
// its design leaves to the defaults came from the page's (#1299): Glass
// leaves everything, so under a design with a band across its cards Default
// and Mariana had the band.
const css = readFileSync("app/globals.css", "utf8");
const set = (selector: string) => {
  const at = css.indexOf(`\n${selector} {\n`);
  expect(at, selector).toBeGreaterThan(-1);
  return { at, tokens: new Set([...css.slice(at, css.indexOf("\n}", at)).matchAll(/^ {2}(--[a-z-]+):/gm)].map((m) => m[1])) };
};

describe("a picture of a design", () => {
  it("starts from the defaults for everything any design sets, and its design comes after them", () => {
    const base = set(":root,\n.design-preview,\n.card-look");
    for (const { id } of DESIGNS) {
      if (id === "glass") continue;
      const own = set(`.design-${id},\n.design-${id} .card-look`);
      expect(own.at, id).toBeGreaterThan(base.at);
      expect([...own.tokens].filter((t) => !base.tokens.has(t)), id).toEqual([]);
    }
  });

  it("is marked as one on a theme's tile", () => {
    const pack = THEME_PACKS[0];
    const { container } = render(<ThemeTile design={pack.design} scene={pack.scene} colors={pack.dark} mode="dark" />);
    expect(container.querySelector(".glass-card")!.parentElement!.classList).toContain("design-preview");
  });

  // Halftone's dark tile was a light gray slab on a light page (#834): the
  // page's light mode reached into it.
  it("is dark on a light page when it's of a dark look", () => {
    const pack = THEME_PACKS[0];
    for (const mode of ["dark", "light"] as const) {
      const tile = render(<ThemeTile design="paper" scene={pack.scene} colors={pack[mode]} mode={mode} />).container.firstElementChild!;
      expect([...tile.classList].filter((c) => c.startsWith("theme-"))).toEqual([`theme-${mode}`]);
    }
    expect(readFileSync("components/theme-builder/PackPreview.tsx", "utf8")).toContain("`theme-${mode}`");
    const within = [...css.matchAll(/^\.theme-light \.design-([a-z]+)(.*),$/gm)];
    expect(within.length).toBeGreaterThan(12);
    for (const [line, , not] of within) expect(not, line).toBe(":not(:where(.theme-dark, .theme-dark *))");
    // With a dark page's own shadows and status colors.
    for (const token of ["shadow-tint", "status-up", "ink-lift"]) expect(css).toMatch(new RegExp(`\\n:root,\\n\\.theme-dark \\{[^}]*--${token}: `));
  });

  // On a page in Corners, Paper's lost its lines and Aero's its gloss to
  // marks that weren't theirs.
  it("keeps its own texture on a page in Corners", () => {
    expect(css).toContain(".design-corners .glass-card:not(:where(.design-preview:not(.design-corners) *)),");
    expect(css).not.toMatch(/\.design-corners \.glass-card \{/);
  });
});
