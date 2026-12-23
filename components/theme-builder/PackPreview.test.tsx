import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PrefsProvider, type DefaultTheme } from "@/components/PrefsProvider";
import { THEME_PACKS, type ThemePack } from "@/lib/theme";
import { PackPreview } from "./PackPreview";

const theme = { mode: "dark", design: "glass", scene: "aurora", font: "jakarta", accentFrom: "#a78bfa", accentTo: "#22d3ee" } as const;
const shown = (fonts: Partial<ThemePack>, site: Partial<DefaultTheme> = {}, props: { mode?: "dark" | "light"; fresh?: boolean } = {}) => {
  const { unmount } = render(
    <PrefsProvider defaults={{ timezone: "UTC", latitude: 0, longitude: 0, units: "metric" }} weatherEnabled={false} defaultTheme={{ ...theme, ...site }}>
      <PackPreview pack={{ ...THEME_PACKS[0], font: undefined, headingFont: undefined, ...fonts }} mode={props.mode ?? "dark"} fresh={props.fresh} />
    </PrefsProvider>
  );
  const { style } = screen.getByTestId("pack-preview");
  expect(style.fontFamily).toBe("var(--font-sans), system-ui, sans-serif");
  const out = ["--font-sans", "--font-heading"].map((v) => style.getPropertyValue(v).replace(/^var\(--font-(\w+)\)$/, "$1"));
  unmount();
  return out;
};

// #823: a theme's preview showed its heading font and never its text's.
describe("a theme's preview", () => {
  it("sets its text and its headings in the theme's fonts", () => {
    expect(shown({ font: "righteous", headingFont: "lora" })).toEqual(["righteous", "lora"]);
    // Headings without one of their own are in the text's.
    expect(shown({ font: "inter" })).toEqual(["inter", "inter"]);
  });

  it("takes what the theme leaves out from the site, as a visitor's page does", () => {
    const site = { font: "lora", headingFont: "playfair", headingFontLight: "oswald" } as const;
    expect(shown({}, site)).toEqual(["lora", "playfair"]);
    expect(shown({ font: "inter" }, site)).toEqual(["inter", "playfair"]);
    expect(shown({ font: "inter" }, site, { mode: "light" })).toEqual(["inter", "oswald"]);
    expect(shown({ headingFont: "bebas" }, site)).toEqual(["lora", "bebas"]);
    // The first run's pick becomes the site's theme and clears its heading font.
    expect(shown({ font: "inter" }, site, { fresh: true })).toEqual(["inter", "inter"]);
  });

  it("isn't in the fonts of the admin looking at it", () => {
    localStorage.setItem("ctrlcenter:font", JSON.stringify({ dark: "fredoka", light: null }));
    localStorage.setItem("ctrlcenter:heading", JSON.stringify({ dark: "bebas", light: null }));
    expect(shown({}, { font: "lora" })).toEqual(["lora", "lora"]);
    localStorage.clear();
  });
});
