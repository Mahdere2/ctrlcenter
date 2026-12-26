import { describe, it, expect } from "vitest";
import { BASE_THEMES, THEME_PACKS, type ModeColors } from "@/lib/theme";
import { asWorn, paletteWith, sameColors, solidIn } from "./paletteColors";
import { withOwnColors } from "./ownColors";

const palette = (name: string) => BASE_THEMES.find((p) => p.name === name)!;
const colorsOf = (name: string): ModeColors => ({ dark: palette(name).dark, light: palette(name).light });
const own = (accentFrom: string): ModeColors => ({ dark: { ...THEME_PACKS[0].dark, accentFrom }, light: THEME_PACKS[0].light });
const mode = (solid: boolean) => ({ dark: solid, light: solid });

// #1347: the theme builder's Solid, which the admin's editor didn't have.
describe("a theme's accent in one color", () => {
  it("wears a palette in its first accent, and is still that palette", () => {
    const navy = colorsOf("Navy");
    expect(asWorn(navy, mode(false))).toEqual(navy);
    const solid = asWorn(navy, mode(true));
    expect(solid.dark).toEqual({ ...navy.dark, accentTo: navy.dark.accentFrom });
    expect(solid.light).toEqual({ ...navy.light, accentTo: navy.light.accentFrom });
    expect(paletteWith(solid)?.name).toBe("Navy");
    // Light's own too.
    const half = asWorn(navy, { dark: true, light: false });
    expect(half.light).toEqual(navy.light);
    expect(paletteWith(half)?.name).toBe("Navy");
    // One color changed is no palette's.
    expect(paletteWith({ ...navy, dark: { ...navy.dark, background: "#123456" } })).toBeUndefined();
  });

  it("is a choice where the palette has two accents, and says nothing where it has one", () => {
    const navy = colorsOf("Navy");
    expect(solidIn(navy, "dark")).toBe(false);
    expect(solidIn(asWorn(navy, { dark: true, light: false }), "dark")).toBe(true);
    expect(solidIn(asWorn(navy, { dark: true, light: false }), "light")).toBe(false);
    const single = BASE_THEMES.find((p) => p.dark.accentFrom.toLowerCase() === p.dark.accentTo.toLowerCase());
    if (single) expect(solidIn({ dark: single.dark, light: single.light }, "dark")).toBe(false);
  });
});

// #1347: one color changed over a palette took the place of the colors the
// theme had before any.
describe("the colors a theme has to go back to", () => {
  it("are the first and the last of its own", () => {
    const first = withOwnColors(undefined, own("#ff0055"));
    expect(first).toEqual(own("#ff0055"));
    expect(withOwnColors(first, own("#ff0055"))).toEqual(first);
    const two = withOwnColors(first, own("#00ff55"));
    expect(sameColors(two, own("#00ff55"))).toBe(true);
    expect(two.before).toEqual(own("#ff0055"));
    // The first stays, whatever comes after.
    const three = withOwnColors(two, own("#5500ff"));
    expect(sameColors(three, own("#5500ff"))).toBe(true);
    expect(three.before).toEqual(own("#ff0055"));
    // Gone back to and left again, it's nothing new.
    expect(withOwnColors(three, own("#ff0055"))).toEqual(three);
  });
});
