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
});
