import { describe, expect, it } from "vitest";
import { goneFonts, missingParts } from "./theme-missing";
import { decodeThemeCode, encodeThemeCode, parseThemesExport, themeCodeNotes, themesExport, type CustomTheme } from "./prefs";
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
    expect(themeCodeNotes(encodeThemeCode(whole as unknown as CustomTheme))).toEqual({ cut: false, unnamed: false, missing: [], fonts: [{ id: "upload0a1b2c3d", name: "" }] });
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
    expect({ ...read, themes: undefined }).toEqual({ themes: undefined, unreadable: 2, unreadableNames: ["Cove"], cut: [], unnamed: [nameless], missing: { [bay]: ["a scene (“volcano”)"] }, fonts: expect.anything() });
  });
});

// #1340: a theme names an uploaded font by an id that means nothing where it's
// brought in.
describe("the uploaded fonts of a theme that's shared", () => {
  const theme = { ...whole, headingFont: "uploadffffffff", typography: { numberFont: "upload0a1b2c3d" } } as unknown as CustomTheme;
  const uploaded = [
    { id: "upload0a1b2c3d", name: "Brand Sans" },
    { id: "uploadffffffff", name: "Lobby" },
    { id: "upload11111111", name: "Not in it" },
  ] as const;
  const inside = (code: string) => JSON.parse(Buffer.from(code.slice(code.indexOf(".") + 1), "base64url").toString("utf8"));

  it("go by name in its code and in a file, the ones it uses and no more", () => {
    const names = { upload0a1b2c3d: "Brand Sans", uploadffffffff: "Lobby" };
    const code = encodeThemeCode(theme, uploaded);
    expect(inside(code).fontNames).toEqual(names);
    expect(themeCodeNotes(code)).toMatchObject({ missing: [], fonts: [{ id: "upload0a1b2c3d", name: "Brand Sans" }, { id: "uploadffffffff", name: "Lobby" }] });
    const file = JSON.parse(JSON.stringify(themesExport([theme, { ...theme, font: "lora", fontLight: "lora", headingFont: "lora", typography: undefined }], uploaded)));
    expect(file.map((t: object) => "fontNames" in t)).toEqual([true, false]);
    const read = parseThemesExport(file);
    expect(read.missing).toEqual({});
    expect(Object.values(read.fonts)).toEqual([[{ id: "upload0a1b2c3d", name: "Brand Sans" }, { id: "uploadffffffff", name: "Lobby" }]]);
  });

  it("leave the rest of a code as it was, so an older version reads the same theme, and one without names still works", () => {
    // What an older version writes, and what it reads of a newer one's: it
    // takes the parts it knows by name, and nothing else.
    const older = inside(encodeThemeCode(theme));
    expect("fontNames" in older).toBe(false);
    const { fontNames, ...rest } = inside(encodeThemeCode(theme, uploaded));
    expect(fontNames).toBeDefined();
    expect(rest).toEqual(older);
    const [plain, withNames] = [encodeThemeCode(theme), encodeThemeCode(theme, uploaded)].map((c) => ({ ...decodeThemeCode(c), id: "" }));
    expect(plain).toMatchObject({ name: "Reef", headingFont: "uploadffffffff" });
    // Nor are the names kept with the theme.
    expect(withNames).toEqual(plain);
    expect(themeCodeNotes(encodeThemeCode(theme)).fonts).toEqual([{ id: "upload0a1b2c3d", name: "" }, { id: "uploadffffffff", name: "" }]);
  });

  it("take a name as text, on one line and no longer than a font's here, whatever else is in its place", () => {
    const named = (fontNames: unknown) => themeCodeNotes(encodeThemeCode({ ...theme, headingFont: undefined, fontNames } as unknown as CustomTheme)).fonts.map((f) => f.name);
    expect(named({ upload0a1b2c3d: "  Brand\n\u202eSans\u0007 " })).toEqual(["Brand Sans"]);
    expect(named({ upload0a1b2c3d: "x".repeat(5000) })[0]).toHaveLength(60);
    for (const bad of [{ upload0a1b2c3d: 7 }, { upload0a1b2c3d: { a: 1 } }, { upload0a1b2c3d: "\u200b \u3164" }, { uploadffffffff: "Another's" }, ["Brand"], "Brand", 7, null]) expect(named(bad), JSON.stringify(bad)).toEqual([""]);
  });

  it("are said by the names that came", () => {
    const [a, b, c] = [{ id: "a", name: "Brand Sans" }, { id: "b", name: "Lobby" }, { id: "c", name: "" }];
    expect(goneFonts([a])).toBe("a font uploaded where it was made (“Brand Sans”), which isn't here, so the standard one shows");
    expect(goneFonts([c])).toBe("a font uploaded where it was made, which isn't here, so the standard one shows");
    expect(goneFonts([a, b, a], 2)).toBe("fonts uploaded where they were made (“Brand Sans” and “Lobby”), which aren't here, so the standard one shows");
    expect(goneFonts([a, c])).toBe("fonts uploaded where it was made (“Brand Sans” and 1 more), which aren't here, so the standard one shows");
    // One font of two themes, the second of which came without its name.
    expect(goneFonts([a, { id: "a", name: "" }], 2)).toBe("a font uploaded where they were made (“Brand Sans”), which isn't here, so the standard one shows");
  });
});
