import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PrefsProvider, type DefaultTheme } from "@/components/PrefsProvider";
import type { CustomTheme } from "@/lib/prefs";
import { THEME_PACKS, packDesign, packScene, type ThemePack } from "@/lib/theme";
import { ThemeTile } from "./ThemeTile";
import { savedType, useWornType } from "./wornType";

const site = { mode: "dark", design: "glass", scene: "aurora", font: "lora", headingFont: "playfair", accentFrom: "#a78bfa", accentTo: "#22d3ee" } as const;

function Tile({ pack, mode = "dark", fresh }: { pack: ThemePack; mode?: "dark" | "light"; fresh?: boolean }) {
  const type = useWornType(fresh)(pack, mode);
  return <ThemeTile design={packDesign(pack, mode === "dark")} scene={packScene(pack, mode === "dark")} colors={pack[mode]} mode={mode} type={type} />;
}

const letters = (own: Partial<ThemePack>, props: { mode?: "dark" | "light"; fresh?: boolean } = {}, defaults: Partial<DefaultTheme> = {}) => {
  const { container, unmount } = render(
    <PrefsProvider defaults={{ timezone: "UTC", latitude: 0, longitude: 0, units: "metric" }} weatherEnabled={false} defaultTheme={{ ...site, ...defaults }}>
      <Tile pack={{ ...THEME_PACKS[0], font: undefined, headingFont: undefined, ...own }} {...props} />
    </PrefsProvider>
  );
  const el = container.querySelector<HTMLElement>(".type-scope")!;
  const font = (v: string) => el.style.getPropertyValue(v).replace(/^var\(--font-(\w+)\)$/, "$1");
  const out = {
    fonts: [font("--font-sans"), font("--font-heading")],
    size: el.style.getPropertyValue("--text-size"),
    weight: el.style.getPropertyValue("--heading-weight"),
    numbers: el.getAttribute("data-numbers"),
    said: el.textContent,
    hidden: !!el.closest("[aria-hidden]"),
  };
  unmount();
  return out;
};

// #1268: themes that differ only by their fonts or their type settings had
// the same tile, in Admin and in the theme builder.
describe("a theme's tile", () => {
  it("has a few letters in the theme's fonts, and the site's where it has none", () => {
    expect(letters({ font: "inter", headingFont: "oswald" })).toMatchObject({ fonts: ["inter", "oswald"], said: "Aaabc 12", hidden: true });
    expect(letters({})).toMatchObject({ fonts: ["lora", "playfair"] });
    // Light mode's own.
    expect(letters({ font: "inter", fontLight: "rubik" }, { mode: "light" }).fonts[0]).toBe("rubik");
    // The first run's pick clears the site's heading font.
    expect(letters({ font: "inter" }, { fresh: true }).fonts).toEqual(["inter", "inter"]);
  });

  // Topography's rings ran through Atelier's letters: a design with next to
  // no fill has its scene quiet, as on a page.
  it("keeps the scene quiet under a design that has no fill", () => {
    const behind = (design: "sketch" | "glass") => {
      const { container, unmount } = render(<ThemeTile design={design} scene="grid" colors={THEME_PACKS[0].dark} mode="dark" />);
      const style = container.firstElementChild!.getAttribute("style")!;
      unmount();
      return style;
    };
    expect(behind("sketch")).toContain("var(--background) 55%");
    expect(behind("glass")).not.toContain("var(--background) 55%");
  });

  it("sets them as the theme sets its type", () => {
    expect(letters({ typography: { textSize: "large", headingWeight: "bold", numberFont: "jetbrains" } })).toMatchObject({ size: "1.15", weight: "700", numbers: "jetbrains" });
    // As standard, said, so the page's own doesn't reach in.
    expect(letters({})).toMatchObject({ size: "1", weight: "initial", numbers: null });
  });

  it("is one of the builder's saved themes as it was saved", () => {
    const saved = { font: "inter", fontLight: "rubik", headingFontLight: "oswald", typography: { textSize: "large" } } as unknown as CustomTheme;
    expect(savedType(saved, "dark")).toEqual({ text: "inter", heading: null, typography: { textSize: "large" } });
    expect(savedType(saved, "light")).toEqual({ text: "rubik", heading: "oswald", typography: null });
  });
});
