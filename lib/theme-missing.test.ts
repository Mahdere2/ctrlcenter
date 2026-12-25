import { describe, expect, it } from "vitest";
import { missingParts, missingWords } from "./theme-missing";
import { encodeThemeCode, parseThemesExport, themeCodeNotes, type CustomTheme } from "./prefs";
import { ICON_COLOR_IDS } from "./icon-style";

const colors = { background: "#000000", foreground: "#ffffff", accentFrom: "#123456", accentTo: "#654321" };
// A theme with everything in it, as this version writes one.
const whole = {
  id: "t1",
  name: "Reef",
  design: "clay",
  designLight: "paper",
  scene: "none",
  sceneLight: "aurora",
  font: "lora",
  fontLight: "upload0a1b2c3d",
  headingFont: "oswald",
  headingFontLight: "lora",
  dark: colors,
  light: colors,
  tune: { radius: 50 },
  sceneFx: { intensity: 40, motion: "calm" },
  density: "compact",
  densityLight: "spacious",
  typography: { textSize: "large", numberFont: "firacode" },
  icons: { color: ICON_COLOR_IDS[1], shape: "circle", size: "large" },
  status: { up: "#00ff00", down: "#ff0000", warning: "#ffff00", info: "#0000ff" },
  wallpaper: { src: "/backgrounds/linen.svg", blur: 4, dim: 10, fit: "tile" },
};

describe("what a theme asks for that this version doesn't have", () => {
  it("is nothing for one written here, whole or with parts left out", () => {
    expect(missingParts(whole)).toEqual([]);
    expect(missingParts({ name: "Old", design: "glass", scene: "aurora", font: "jakarta", background: "#000000", foreground: "#ffffff", accentFrom: "#123456", accentTo: "#654321" })).toEqual([]);
    expect(missingParts({ ...whole, density: null, status: undefined })).toEqual([]);
    expect([null, "x", 4].map(missingParts)).toEqual([[], [], []]);
    // What encoding leaves in is what's looked for.
    expect(themeCodeNotes(encodeThemeCode(whole as unknown as CustomTheme))).toEqual({ cut: false, unnamed: false, missing: [] });
  });

  it("names each part once, whichever mode it's in", () => {
    const newer = {
      ...whole,
      design: "origami",
      designLight: "origami",
      sceneLight: "volcano",
      sceneFx: { motion: "wild" },
      headingFontLight: "nosuch",
      typography: { numberFont: "nosuch", headingCase: "sponge" },
      density: "tiny",
      icons: { shape: "star" },
      statusLight: "loud",
      wallpaperLight: { src: "javascript:alert(1)" },
      sparkles: true,
    };
    expect(missingParts(newer)).toEqual(["design", "scene", "scene motion", "wallpaper", "font", "heading case", "density", "icon shape", "set of status colors", "newer setting"]);
    expect(missingWords(["design"])).toBe("a design");
    expect(missingWords(["design", "font", "icon shape"])).toBe("a design, a font and an icon shape");
  });

  it("is said of each theme in a file, with the ones that can't be read and have no name", () => {
    const read = parseThemesExport([whole, { ...whole, name: "Bay", scene: "volcano" }, { ...whole, name: " " }, { name: "Cove" }, 7]);
    expect(read.themes.map((t) => t.name)).toEqual(["Reef", "Bay", "Untitled theme"]);
    expect({ ...read, themes: undefined }).toEqual({ themes: undefined, unreadable: 2, unreadableNames: ["Cove"], cut: 0, unnamed: 1, missing: [{ name: "Bay", parts: ["scene"] }] });
  });
});
