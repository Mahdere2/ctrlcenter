import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PrefsProvider, type DefaultTheme } from "@/components/PrefsProvider";
import type { CustomTheme } from "@/lib/prefs";
import { THEME_PACKS, packDesign, packScene, type DesignId, type SceneId, type ThemePack } from "@/lib/theme";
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
  const behind = (design: DesignId, scene: SceneId, glow?: number) => {
    const { container, unmount } = render(<ThemeTile design={design} scene={scene} colors={THEME_PACKS[0].dark} mode="dark" glow={glow} />);
    const style = container.firstElementChild!.getAttribute("style")!.match(/(?:^|; )background: ([^;]*)/)![1];
    unmount();
    return style;
  };
  it("keeps the scene quiet under a design that has no fill", () => {
    expect(behind("sketch", "grid")).toContain("var(--background) 55%");
    expect(behind("glass", "grid")).not.toContain("var(--background) 55%");
  });

  // #1335: Lagoon's rays were solid bars around its card, where the page has
  // a hint of them, and Halftone had dots that its design leaves out.
  it("has a scene about as strong as the page does, and none that the design hides", () => {
    const over = (scene: SceneId) => Number(/^linear-gradient\(color-mix\(in srgb, var\(--background\) (\d+)%/.exec(behind("glass", scene))?.[1] ?? 0);
    expect(over("aurora")).toBeGreaterThan(0);
    expect(over("rays")).toBeGreaterThan(over("aurora"));
    // Drawn faint already.
    expect([over("vellum"), over("noise")]).toEqual([0, 0]);
    expect(behind("paper", "dots")).toBe("var(--background)");
    // Shown again by its tune, as on a page.
    expect(behind("paper", "dots", 150)).toContain("radial-gradient");
    expect(behind("paper", "snow")).toContain("radial-gradient");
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
