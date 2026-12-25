import { describe, expect, it } from "vitest";
import { missingParts } from "./theme-missing";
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

  it("names each part once, whichever mode it's in, and which it is", () => {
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
    expect(missingParts(newer)).toEqual([
      "a design (“origami”)",
      "a scene (“volcano”)",
      "a scene motion (“wild”)",
      "a wallpaper",
      "a font (“nosuch”)",
      "a heading case (“sponge”)",
      "a density (“tiny”)",
      "an icon shape (“star”)",
      "a set of status colors (“loud”)",
      "a newer setting (“sparkles”)",
    ]);
    expect(missingParts({ ...whole, font: "gone", headingFont: "lost", density: "airy", densityLight: "tight" })).toEqual(["fonts (“gone” and “lost”)", "densities (“airy” and “tight”)"]);
  });

  it("shows only what's an id, cut short, as a file can hold anything", () => {
    expect(missingParts({ ...whole, design: "x".repeat(200) })).toEqual([`a design (“${"x".repeat(24)}…”)`]);
    for (const design of ["Sign in at evil.example", "a\u202eb", "<b>", "", 7, {}]) expect(missingParts({ ...whole, design })).toEqual(["a design"]);
    expect(missingParts({ ...whole, font: "a1", fontLight: "b2", headingFont: "c3", headingFontLight: "d4" })).toEqual(["fonts (“a1”, “b2”, “c3” and 1 more)"]);
  });

  it("is said of each theme in a file, with the ones that can't be read and have no name", () => {
    const read = parseThemesExport([whole, { ...whole, name: "Bay", scene: "volcano" }, { ...whole, name: " " }, { name: "Cove" }, 7]);
    expect(read.themes.map((t) => t.name)).toEqual(["Reef", "Bay", "Untitled theme"]);
    const [, bay, nameless] = read.themes.map((t) => t.id);
    expect({ ...read, themes: undefined }).toEqual({ themes: undefined, unreadable: 2, unreadableNames: ["Cove"], cut: [], unnamed: [nameless], missing: { [bay]: ["a scene (“volcano”)"] } });
  });
});
