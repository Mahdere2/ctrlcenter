import { describe, it, expect, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { PrefsProvider, useLookPrefs, type DefaultTheme } from "@/components/PrefsProvider";
import type { ThemePack } from "@/lib/theme";

// Applying a site theme from the Themes tab (#363): every part it carries —
// the wallpaper above all — must be on <html> once the click has run, not
// after the next unrelated repaint. The paint is read straight off the
// document, the way the stylesheet sees it.

const DEFAULT_THEME: DefaultTheme = {
  mode: "dark",
  design: "glass",
  scene: "aurora",
  font: "jakarta",
  accentFrom: "#a5f3fc",
  accentTo: "#4ade80",
};

const colors = {
  dark: { background: "#171512", foreground: "#ebe5d8", accentFrom: "#e8b04b", accentTo: "#d9674f" },
  light: { background: "#f4efe4", foreground: "#2a2521", accentFrom: "#b7791f", accentTo: "#b4473a" },
};
const WITH_WALLPAPER: ThemePack = {
  name: "Atelier",
  design: "sketch",
  scene: "topography",
  wallpaper: { src: "/backgrounds/linen.svg", blur: 0, dim: 0, fit: "tile" },
  wallpaperLight: { src: "/backgrounds/linen.svg", blur: 0, dim: 0, fit: "tile" },
  status: { up: "#11aa77", down: "#cc3344", warning: "#ddaa00", info: "#2299dd" },
  tune: { radius: 140, fill: 100, border: 100, blur: 100, shadow: 100, glow: 100 },
  ...colors,
};
const WITHOUT: ThemePack = { name: "Plain", design: "flat", scene: "none", ...colors };
const WITH_FONT: ThemePack = { name: "Terminal", design: "console", scene: "glyphs", font: "jetbrains", headingFont: "jetbrains", ...colors };
// Type settings, and a light look with fonts and type of its own (#824, #1265).
const WITH_TYPE: ThemePack = {
  name: "Ledger",
  design: "paper",
  scene: "none",
  font: "inter",
  fontLight: "lora",
  headingFont: "playfair",
  headingFontLight: "outfit",
  typography: { textSize: "large", headingWeight: "bold", headingSpacing: "wide", headingCase: "smallcaps", numberFont: "jetbrains" },
  typographyLight: { textSize: "small" },
  ...colors,
};

function Picker() {
  const { applyPack } = useLookPrefs();
  return (
    <>
      <button onClick={() => applyPack(WITH_WALLPAPER, "dark")}>wallpaper</button>
      <button onClick={() => applyPack(WITHOUT, "dark")}>plain</button>
      <button onClick={() => applyPack(WITH_FONT, "dark")}>mono</button>
      <button onClick={() => applyPack(WITH_TYPE, "dark")}>type</button>
      <button onClick={() => applyPack(WITH_TYPE, "light")}>type light</button>
      <button onClick={() => applyPack(WITH_FONT, "light")}>mono light</button>
    </>
  );
}

const html = () => document.documentElement.style;

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("style");
  document.documentElement.className = "";
  // jsdom has no matchMedia; "dark" mode never consults it, but the
  // provider's mount listener does.
  window.matchMedia = () =>
    ({ matches: true, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;
  render(
    <PrefsProvider
      defaults={{ timezone: "UTC", latitude: 0, longitude: 0, units: "metric" }}
      weatherEnabled={false}
      defaultTheme={DEFAULT_THEME}
    >
      <Picker />
    </PrefsProvider>
  );
});

describe("applying a theme pack (#363)", () => {
  it("paints the pack's wallpaper at once, and clears it for a pack without one", () => {
    expect(html().getPropertyValue("--wallpaper-image")).toBe("");
    act(() => screen.getByText("wallpaper").click());
    expect(html().getPropertyValue("--wallpaper-image")).toContain("linen.svg");
    act(() => screen.getByText("plain").click());
    expect(html().getPropertyValue("--wallpaper-image")).toBe("");
  });

  it("restores the site default font and heading font for a pack without its own (#373)", () => {
    const classes = () => [...document.documentElement.classList].filter((c) => /^(font|heading)-/.test(c));
    act(() => screen.getByText("mono").click());
    expect(classes()).toEqual(["font-jetbrains", "heading-jetbrains"]);
    // Jakarta is the site default here and carries no class.
    act(() => screen.getByText("plain").click());
    expect(classes()).toEqual([]);
  });

  it("paints the pack's type settings at once, and the site's again for a pack without (#824)", () => {
    const root = document.documentElement;
    const tokens = () =>
      ["--text-size", "--heading-weight", "--heading-spacing", "--label-transform", "--label-caps", "--font-numbers"].map((t) => html().getPropertyValue(t));
    expect(tokens()).toEqual(["", "", "", "", "", ""]);
    act(() => screen.getByText("type").click());
    expect(tokens()).toEqual(["1.15", "700", "0.05em", "none", "small-caps", "var(--font-jetbrains)"]);
    expect(root.getAttribute("data-numbers")).toBe("jetbrains");
    expect(root.getAttribute("data-heading-spacing")).toBe("wide");
    act(() => screen.getByText("plain").click());
    expect(tokens()).toEqual(["", "", "", "", "", ""]);
    expect(root.hasAttribute("data-numbers")).toBe(false);
    expect(root.hasAttribute("data-heading-spacing")).toBe(false);
    expect(window.localStorage.getItem("ctrlcenter:typography")).toBeNull();
  });

  it("gives light mode the pack's own fonts and type settings, else its dark ones (#1265)", () => {
    const stored = (key: string) => JSON.parse(window.localStorage.getItem(key) ?? "null");
    act(() => screen.getByText("type light").click());
    expect(stored("ctrlcenter:font")).toMatchObject({ light: "lora" });
    expect(stored("ctrlcenter:heading")).toMatchObject({ light: "outfit" });
    expect(stored("ctrlcenter:typography")).toMatchObject({ light: { textSize: "small" } });
    // One with dark's alone: light follows them.
    act(() => screen.getByText("mono light").click());
    expect(stored("ctrlcenter:font")).toMatchObject({ light: "jetbrains" });
    expect(stored("ctrlcenter:heading")).toMatchObject({ light: "jetbrains" });
    expect(stored("ctrlcenter:typography")).toBeNull();
  });

  it("paints the pack's tune and status colors in the same click", () => {
    act(() => screen.getByText("wallpaper").click());
    expect(html().getPropertyValue("--tune-radius")).toBe("1.4");
    expect(html().getPropertyValue("--status-up")).toBe("#11aa77");
    act(() => screen.getByText("plain").click());
    expect(html().getPropertyValue("--tune-radius")).not.toBe("1.4");
    expect(html().getPropertyValue("--status-up")).not.toBe("#11aa77");
  });
});
