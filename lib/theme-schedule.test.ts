import { describe, it, expect } from "vitest";
import { editedOwnType, lightPackType, packType, recordOwnType, scheduleState, siteOwnType, siteOwnTypeFrom, themeWithPack, withOwnType, wornType, zonedParts, zonedToUtc } from "./theme-schedule";
import { THEME_PACKS, type ThemePack } from "./theme";
import { settingsSchema, themeInputSchema } from "./schema";

const NY = "America/New_York";
const LONDON = { latitude: 51.5074, longitude: -0.1278 };
const at = (iso: string) => Date.parse(iso);
const fixed = { mode: "fixed" as const, dayStart: "07:00", nightStart: "19:00" };
const sun = { mode: "sun" as const, dayStart: "07:00", nightStart: "19:00" };

describe("zoned time (#336)", () => {
  it("reads the wall clock in a zone and finds the instant for one", () => {
    expect(zonedParts(at("2024-03-10T15:00:00Z"), NY)).toEqual({ y: 2024, m: 3, d: 10, h: 11, min: 0 });
    // 07:00 EST on March 9 is 12:00Z; after the spring forward on the 10th,
    // 07:00 EDT is 11:00Z.
    expect(zonedToUtc({ y: 2024, m: 3, d: 9, h: 7, min: 0 }, NY)).toBe(at("2024-03-09T12:00:00Z"));
    expect(zonedToUtc({ y: 2024, m: 3, d: 10, h: 7, min: 0 }, NY)).toBe(at("2024-03-10T11:00:00Z"));
    // An unknown zone reads as UTC rather than throwing.
    expect(zonedToUtc({ y: 2024, m: 1, d: 1, h: 0, min: 0 }, "Nowhere/Nope")).toBe(at("2024-01-01T00:00:00Z"));
  });

  // #476: in a gap the two settling passes alternated between the offsets
  // and stopped on the second, which was the later offset in New York.
  it("puts a time inside a spring-forward gap just after it, in any zone", () => {
    // 02:30 on 2024-03-10 doesn't exist in New York: 03:30 EDT.
    expect(zonedToUtc({ y: 2024, m: 3, d: 10, h: 2, min: 30 }, NY)).toBe(at("2024-03-10T07:30:00Z"));
    // 02:30 on 2024-03-31 doesn't exist in Berlin: 03:30 CEST.
    expect(zonedToUtc({ y: 2024, m: 3, d: 31, h: 2, min: 30 }, "Europe/Berlin")).toBe(
      at("2024-03-31T01:30:00Z")
    );
    // 00:30 on 2024-09-08 doesn't exist in Santiago: 01:30 (UTC-3).
    expect(zonedToUtc({ y: 2024, m: 9, d: 8, h: 0, min: 30 }, "America/Santiago")).toBe(
      at("2024-09-08T04:30:00Z")
    );
  });

  it("takes the first of a time a fall-back shows twice, in any zone", () => {
    // 01:30 on 2024-11-03 in New York: EDT first.
    expect(zonedToUtc({ y: 2024, m: 11, d: 3, h: 1, min: 30 }, NY)).toBe(at("2024-11-03T05:30:00Z"));
    // 02:30 on 2024-10-27 in Berlin: CEST first.
    expect(zonedToUtc({ y: 2024, m: 10, d: 27, h: 2, min: 30 }, "Europe/Berlin")).toBe(
      at("2024-10-27T00:30:00Z")
    );
    // 02:30 on 2024-04-07 in Sydney: AEDT first.
    expect(zonedToUtc({ y: 2024, m: 4, d: 7, h: 2, min: 30 }, "Australia/Sydney")).toBe(
      at("2024-04-06T15:30:00Z")
    );
  });
});

describe("scheduleState, fixed times (#336)", () => {
  it("knows the phase and the next switch in the site's zone, across midnight and a DST change", () => {
    // 11:00 EDT on March 10: day until 19:00 EDT (23:00Z).
    expect(scheduleState(fixed, LONDON, NY, at("2024-03-10T15:00:00Z"))).toEqual({
      phase: "day",
      nextSwitch: at("2024-03-10T23:00:00Z"),
    });
    // 20:00 EST on March 9: night until 07:00 EDT on the 10th (11:00Z).
    expect(scheduleState(fixed, LONDON, NY, at("2024-03-10T01:00:00Z"))).toEqual({
      phase: "night",
      nextSwitch: at("2024-03-10T11:00:00Z"),
    });
    // Exactly at a switch, the new phase.
    expect(scheduleState(fixed, LONDON, NY, at("2024-03-10T11:00:00Z")).phase).toBe("day");
  });

  it("takes a night that starts before the day on the clock", () => {
    const late = { mode: "fixed" as const, dayStart: "22:00", nightStart: "06:00" };
    expect(scheduleState(late, LONDON, "UTC", at("2024-01-01T23:00:00Z")).phase).toBe("day");
    expect(scheduleState(late, LONDON, "UTC", at("2024-01-01T12:00:00Z")).phase).toBe("night");
  });

  it("falls back to 07:00/19:00 for a malformed time", () => {
    const bad = { mode: "fixed" as const, dayStart: "7am", nightStart: "" };
    expect(scheduleState(bad, LONDON, "UTC", at("2024-01-01T08:00:00Z"))).toEqual({
      phase: "day",
      nextSwitch: at("2024-01-01T19:00:00Z"),
    });
  });
});

describe("scheduleState, sunrise and sunset (#336)", () => {
  it("follows the sun at the weather location", () => {
    const noon = scheduleState(sun, LONDON, "Europe/London", at("2024-06-21T12:00:00Z"));
    expect(noon.phase).toBe("day");
    expect(Math.abs(noon.nextSwitch! - at("2024-06-21T20:21:00Z"))).toBeLessThan(4 * 60000);
    const night = scheduleState(sun, LONDON, "Europe/London", at("2024-06-21T22:00:00Z"));
    expect(night.phase).toBe("night");
    expect(Math.abs(night.nextSwitch! - at("2024-06-22T03:43:00Z"))).toBeLessThan(4 * 60000);
  });

  it("holds a polar day or night, looking again at the next midnight", () => {
    const tromso = { latitude: 69.65, longitude: 18.96 };
    const day = scheduleState(sun, tromso, "Europe/Oslo", at("2024-06-21T12:00:00Z"));
    expect(day.phase).toBe("day");
    expect(day.nextSwitch).toBe(at("2024-06-21T22:00:00Z")); // midnight CEST on the 22nd
    expect(scheduleState(sun, tromso, "Europe/Oslo", at("2024-12-21T12:00:00Z")).phase).toBe("night");
  });
});

describe("themeWithPack (#336)", () => {
  const theme = settingsSchema.parse({}).theme;

  it("lays the pack over the site theme for both modes, with its own light parts only when they differ", () => {
    const tide = THEME_PACKS.find((p) => p.name === "Tide")!;
    const t = themeWithPack(theme, { ...tide, designLight: "paper" }, "dark");
    expect(t.mode).toBe("dark");
    expect(t.preset).toBe("Tide");
    expect(t.design).toBe(tide.design);
    expect(t.designLight).toBe("paper");
    expect(t.sceneLight).toBeUndefined();
    expect(t.background).toBe(tide.dark.background);
    expect(t.backgroundLight).toBe(tide.light.background);
    expect(t.accentFrom).toBe(tide.dark.accentFrom);
    expect(t.accentFromLight).toBe(tide.light.accentFrom === tide.dark.accentFrom ? undefined : tide.light.accentFrom);
    // What comes out is a valid site theme.
    expect(themeInputSchema.safeParse(t).success).toBe(true);
  });

  it("leaves the theme alone without a pack, taking only the mode", () => {
    expect(themeWithPack(theme, undefined)).toBe(theme);
    expect(themeWithPack(theme, undefined, "light").mode).toBe("light");
  });

  it("keeps the site's fonts under a pack without its own, as a visitor applying it does (#373, #395)", () => {
    const fonted = { ...theme, font: "inter" as const, fontLight: "lora" as const, headingFont: "lora" as const, headingFontLight: "inter" as const };
    const tide = THEME_PACKS.find((p) => p.name === "Tide")!;
    const plain = themeWithPack(fonted, tide);
    expect(plain.font).toBe("inter");
    expect(plain.fontLight).toBe("lora");
    expect(plain.headingFont).toBe("lora");
    expect(plain.headingFontLight).toBe("inter");
    // A pack with fonts of its own brings them for both modes.
    const own = themeWithPack(fonted, { ...tide, font: "jetbrains", headingFont: "jetbrains" });
    expect(own.font).toBe("jetbrains");
    expect(own.fontLight).toBeUndefined();
    expect(own.headingFont).toBe("jetbrains");
    expect(own.headingFontLight).toBeUndefined();
  });

  it("brings a pack's light fonts with it (#1265)", () => {
    const fonted = { ...theme, font: "inter" as const, fontLight: "lora" as const, headingFontLight: "inter" as const };
    const tide = THEME_PACKS.find((p) => p.name === "Tide")!;
    const t = themeWithPack(fonted, { ...tide, font: "jetbrains", fontLight: "outfit", headingFont: "playfair", headingFontLight: "lora" });
    expect(t).toMatchObject({ font: "jetbrains", fontLight: "outfit", headingFont: "playfair", headingFontLight: "lora" });
    expect(themeInputSchema.safeParse(t).success).toBe(true);
    // One that sets light mode's font alone leaves the site's for dark.
    expect(themeWithPack(fonted, { ...tide, fontLight: "outfit" })).toMatchObject({ font: "inter", fontLight: "outfit" });
  });

  it("keeps the site's type settings under a pack without its own, and takes a pack's per mode (#824)", () => {
    const set = { ...theme, typography: { textSize: "large" as const }, typographyLight: { numberFont: "inter" as const } };
    const tide = THEME_PACKS.find((p) => p.name === "Tide")!;
    expect(themeWithPack(set, tide)).toMatchObject({ typography: { textSize: "large" }, typographyLight: { numberFont: "inter" } });
    // A pack's dark settings alone: light follows them, not the site's.
    const dark = themeWithPack(set, { ...tide, typography: { headingCase: "smallcaps" } });
    expect(dark.typography).toEqual({ headingCase: "smallcaps" });
    expect(dark.typographyLight).toBeUndefined();
    const both = themeWithPack(set, { ...tide, typography: { headingCase: "smallcaps" }, typographyLight: {} });
    expect(both.typographyLight).toEqual({});
    expect(themeInputSchema.safeParse(both).success).toBe(true);
  });
});

describe("themeSchedule settings (#336)", () => {
  it("defaults to off at sunrise/sunset, and keeps a bad time at the default", () => {
    const s = settingsSchema.parse({});
    expect(s.themeSchedule).toEqual({ enabled: false, mode: "sun", day: "", night: "", dayStart: "07:00", nightStart: "19:00" });
    expect(settingsSchema.parse({ themeSchedule: { enabled: true, dayStart: "25:00" } }).themeSchedule.dayStart).toBe("07:00");
  });
});

// #1289: a default theme's fonts and type settings are the theme's, not
// the site's own. A theme with none of its own was worn in them: by a
// visitor, by the schedule, on a board, and by the site itself once that
// theme stopped being its default.
describe("the site's own fonts and type settings (#1289)", () => {
  const base = settingsSchema.parse({}).theme;
  const tide = THEME_PACKS.find((p) => p.name === "Tide")!;
  const plain = { ...tide, name: "Plain", font: undefined, headingFont: undefined };
  const worn = {
    ...tide,
    name: "Worn",
    font: "lora" as const,
    fontLight: "inter" as const,
    headingFont: "poppins" as const,
    headingFontLight: "oswald" as const,
    typography: { textSize: "large" as const },
    typographyLight: { headingCase: "normal" as const },
  };
  const darkOnly = { ...tide, name: "Dark only", font: "rubik" as const, headingFont: "bebas" as const, typography: { headingWeight: "bold" as const } };
  const packs = [plain, worn, darkOnly];
  // As Site look saves it with Worn the default.
  const site = { ...base, preset: "Worn", font: worn.font, fontLight: worn.fontLight, headingFont: worn.headingFont, headingFontLight: worn.headingFontLight, typography: worn.typography, typographyLight: worn.typographyLight };

  it("are the shipped ones where the site's are its default theme's", () => {
    expect(siteOwnType(site, packs)).toEqual({ font: "jakarta", fontLight: undefined, headingFont: undefined, headingFontLight: undefined, typography: undefined, typographyLight: undefined });
  });

  it("are the site's where they differ from the theme's, each by itself", () => {
    const set = { ...site, font: "outfit" as const, headingFontLight: "lora" as const, typography: { textSize: "small" as const } };
    expect(siteOwnType(set, packs)).toEqual({ font: "outfit", fontLight: undefined, headingFont: undefined, headingFontLight: "lora", typography: { textSize: "small" }, typographyLight: undefined });
    // No default theme, or one without any: all the site's own.
    const own = { ...base, preset: "Plain", font: "inter" as const, fontLight: "lora" as const, typographyLight: { textSize: "small" as const } };
    expect(siteOwnType(own, packs)).toMatchObject({ font: "inter", fontLight: "lora", typographyLight: { textSize: "small" } });
    expect(withOwnType(own, packs)).toBe(own);
    expect(siteOwnType({ ...own, preset: "Gone" }, packs)).toMatchObject({ font: "inter", fontLight: "lora" });
  });

  it("count a separate light theme's light look as that theme's", () => {
    const two = { ...base, preset: "Plain", presetLight: "Worn", font: "outfit" as const, fontLight: "inter" as const, headingFontLight: "oswald" as const, typographyLight: { headingCase: "normal" as const } };
    expect(siteOwnType(two, packs)).toEqual({ font: "outfit", fontLight: undefined, headingFont: undefined, headingFontLight: undefined, typography: undefined, typographyLight: undefined });
  });

  // The third pass: comparing couldn't tell the theme's from the site's own
  // once the theme was deleted, for a look that names no theme, or after
  // one type setting was changed in Site look. So it's recorded.
  it("are the site's record of them, where it has one", () => {
    const kept = { font: "outfit" as const, headingFont: "lora" as const, typographyLight: { textSize: "small" as const } };
    expect(siteOwnType({ ...site, ownType: kept }, packs)).toEqual(kept);
    // Whatever the themes say, or with none to say: a deleted default, a look set as the site theme.
    expect(siteOwnType({ ...site, preset: "Gone", ownType: kept }, packs)).toEqual(kept);
    expect(siteOwnType({ ...site, preset: undefined, ownType: kept }, packs)).toEqual(kept);
    expect(withOwnType({ ...site, ownType: kept }, packs).own).toEqual(kept);
    // And against a theme as it was, where the gallery no longer has it so.
    expect(siteOwnTypeFrom({ ...site, preset: "Gone" }, worn, undefined)).toMatchObject({ font: "jakarta" });
    expect(siteOwnTypeFrom({ ...site, preset: "Gone" }, undefined, undefined)).toMatchObject({ font: "lora", headingFont: "poppins" });
  });

  it("are recorded while the site wears type that isn't its own, and not while it wears its own", () => {
    const own = { font: "outfit" as const, typography: { textSize: "small" as const } };
    const wearing = recordOwnType(site, own, worn, undefined);
    // The density by name, the standard too (#1297).
    expect(wearing.ownType).toEqual({ ...own, density: "comfortable" });
    expect(wearing).toMatchObject({ font: "lora", typography: { textSize: "large" } });
    // Under a theme without any, the site wears its own: nothing to say.
    const mine = { ...base, preset: "Plain", font: "outfit" as const, typography: { textSize: "small" as const }, ownType: own };
    expect("ownType" in recordOwnType(mine, own, plain, undefined)).toBe(false);
    // The shipped ones under a theme with its own would be worked out the
    // same, and are kept all the same: the theme can change, or go.
    expect(recordOwnType(site, { font: "jakarta" }, worn, undefined).ownType).toEqual({ font: "jakarta", density: "comfortable" });
  });

  it("are recorded where the site's own font is the very one its theme carries, which working it out would take for the theme's", () => {
    const lora = { ...base, preset: "Dark only", font: "rubik" as const, headingFont: "bebas" as const, typography: darkOnly.typography };
    const own = { font: "rubik" as const, headingFont: "bebas" as const, typography: { headingWeight: "bold" as const } };
    expect(siteOwnType(lora, packs)).toMatchObject({ font: "jakarta" });
    expect(recordOwnType(lora, own, darkOnly, undefined).ownType).toEqual({ ...own, density: "comfortable" });
    expect(siteOwnType(recordOwnType(lora, own, darkOnly, undefined), packs)).toEqual(own);
  });

  it("take an edit on Site look to the one setting, in what the site wears and in its own", () => {
    const own = { font: "outfit" as const, typography: { headingCase: "normal" as const } };
    const wears = { font: "lora" as const, headingFont: "poppins" as const, typography: { textSize: "large" as const, numberFont: "jetbrains" as const, headingWeight: "light" as const } };
    // Text size to Standard: the theme's number font and headings stay the theme's.
    expect(editedOwnType(own, wears, { ...wears, typography: { numberFont: "jetbrains", headingWeight: "light" } })).toEqual(own);
    // To Small: that part is the site's own now, beside the one it had.
    expect(editedOwnType(own, wears, { ...wears, typography: { ...wears.typography, textSize: "small" } }).typography).toEqual({ textSize: "small", headingCase: "normal" });
    // A font is the one field.
    expect(editedOwnType(own, wears, { ...wears, font: "rubik" })).toEqual({ ...own, font: "rubik" });
    expect(editedOwnType({ ...own, headingFont: "bebas" }, wears, { ...wears, headingFont: undefined }).headingFont).toBeUndefined();
    // Light mode parting from dark's, a part of its own, and following again.
    const parted = editedOwnType(own, wears, { ...wears, typographyLight: wears.typography });
    expect(parted.typographyLight).toEqual({ headingCase: "normal" });
    const light = editedOwnType(parted, { ...wears, typographyLight: wears.typography }, { ...wears, typographyLight: { ...wears.typography, headingSpacing: "wide" } });
    expect(light.typographyLight).toEqual({ headingSpacing: "wide", headingCase: "normal" });
    expect(editedOwnType(light, { ...wears, typographyLight: wears.typography }, wears).typographyLight).toBeUndefined();
    // All of light's standard is still its own.
    expect(editedOwnType({ font: "outfit" }, wears, { ...wears, typographyLight: {} }).typographyLight).toEqual({});
  });

  it("are what a separate light theme without fonts gives light mode, not the default theme's", () => {
    const own = { font: "outfit" as const, typography: { textSize: "small" as const } };
    const dark = { font: "lora" as const, headingFont: "poppins" as const, typography: { textSize: "large" as const } };
    // The site's own: its font named, a heading in the text's font, its own text size.
    expect(lightPackType(own, plain, dark)).toEqual({ fontLight: "outfit", headingFontLight: "outfit", typographyLight: { textSize: "small" } });
    // Standard, under a dark mode that isn't, says so.
    expect(lightPackType({ font: "outfit" }, plain, dark).typographyLight).toEqual({});
    // Left out where light then has what dark wears.
    expect(lightPackType({ font: "lora", headingFont: "poppins", typography: { textSize: "large" } }, plain, dark)).toEqual({ fontLight: undefined, headingFontLight: undefined, typographyLight: undefined });
    // A light theme's own light look, whole, named even where dark wears the same.
    expect(lightPackType(own, worn, dark)).toEqual({ fontLight: "inter", headingFontLight: "oswald", typographyLight: { headingCase: "normal" } });
    expect(lightPackType(own, { ...plain, font: "lora" }, dark).fontLight).toBe("lora");
  });

  it("have the site's density with them, a theme's leaving with it (#1297)", () => {
    const airy: ThemePack = { ...plain, name: "Airy", density: "spacious" };
    const gallery = [...packs, airy];
    const own = { ...base, preset: "Plain", density: "compact" as const };
    expect(packType(own, airy)).toMatchObject({ density: "spacious", densityLight: undefined });
    expect(packType(own, plain).density).toBe("compact");
    // For a phase and a board's theme, and what a theme put on over those is worn in.
    const phase = themeWithPack(withOwnType(own, gallery), airy);
    expect(phase).toMatchObject({ density: "spacious", own: { density: "compact" } });
    expect(themeWithPack(phase, plain).density).toBe("compact");
    // A config with no record: the density its default theme carries is the theme's.
    expect(siteOwnType({ ...base, preset: "Airy", density: "spacious" as const }, gallery).density).toBeUndefined();
    expect(siteOwnType({ ...base, preset: "Airy", density: "compact" as const }, gallery).density).toBe("compact");
    expect(siteOwnType({ ...base, preset: "Plain", presetLight: "Airy", densityLight: "spacious" as const }, gallery).densityLight).toBeUndefined();
    // A record from before a theme could set it doesn't name it: one set by
    // hand is the site's own, not lost for the standard.
    const older = { ...base, preset: "Worn", font: "lora" as const, density: "compact" as const, ownType: { font: "outfit" as const } };
    expect(siteOwnType(older, gallery)).toMatchObject({ font: "outfit", density: "compact" });
    expect(siteOwnType({ ...older, ownType: { font: "outfit" as const, density: "comfortable" as const } }, gallery).density).toBeUndefined();
    // The site sends its own along where the density is all that differs.
    expect(withOwnType({ ...base, preset: "Airy", density: "spacious" as const }, gallery).own).toEqual({ font: base.font });
  });

  it("have the site's icons with them, one set for both modes (#832)", () => {
    const mono: ThemePack = { ...plain, name: "Mono", icons: { color: "mono" } };
    const stock: ThemePack = { ...plain, name: "Stock", icons: {} };
    const gallery = [...packs, mono, stock];
    const own = { ...base, preset: "Plain", icons: { size: "large" as const } };
    expect(packType(own, mono).icons).toEqual({ color: "mono" });
    expect(packType(own, plain).icons).toEqual({ size: "large" });
    expect(packType(own, stock).icons).toEqual({});
    // A separate light theme's icons aren't light mode's: the site has one set.
    expect("icons" in lightPackType(own, mono, own)).toBe(false);
    const phase = themeWithPack(withOwnType(own, gallery), mono);
    expect(phase).toMatchObject({ icons: { color: "mono" }, own: { icons: { size: "large" } } });
    expect(themeWithPack(phase, plain).icons).toEqual({ size: "large" });
    // With no record, the ones its default theme carries are the theme's.
    expect(siteOwnType({ ...base, preset: "Mono", icons: { color: "mono" as const } }, gallery).icons).toBeUndefined();
    expect(siteOwnType({ ...base, preset: "Mono", icons: { color: "accent" as const } }, gallery).icons).toEqual({ color: "accent" });
    // Recorded while the site wears others, those as the app draws them too,
    // which isn't a record from before there were any.
    const wearing = { ...base, preset: "Mono", icons: { color: "mono" as const } };
    expect(recordOwnType(wearing, { font: "jakarta" }, mono, undefined).ownType).toEqual({ font: "jakarta", density: "comfortable", icons: {} });
    expect(siteOwnType(recordOwnType(wearing, { font: "jakarta" }, mono, undefined), gallery).icons).toBeUndefined();
    const older = { ...base, preset: "Worn", font: "lora" as const, icons: { size: "small" as const }, ownType: { font: "outfit" as const } };
    expect(siteOwnType(older, gallery).icons).toEqual({ size: "small" });
    // Nothing about icons is written where there are none on either side.
    expect("icons" in recordOwnType(site, { font: "jakarta" }, worn, undefined).ownType!).toBe(false);
    // An edit takes the one part to the site's own.
    const wears = { font: "jakarta" as const, icons: { color: "mono" as const, shape: "circle" as const } };
    expect(editedOwnType({ font: "jakarta", icons: { size: "large" } }, wears, { ...wears, icons: { color: "mono", shape: "squircle" } }).icons).toEqual({ shape: "squircle", size: "large" });
    expect(editedOwnType({ font: "jakarta", icons: { size: "large" } }, wears, wears).icons).toEqual({ size: "large" });
  });

  it("ride along with the site theme only where they aren't the ones it has", () => {
    expect(withOwnType(site, packs).own).toEqual(siteOwnType(site, packs));
    expect("own" in withOwnType({ ...base, preset: "Plain" }, packs)).toBe(false);
  });

  it("are what the schedule's and a board's theme without fonts is worn in", () => {
    const phase = themeWithPack(withOwnType(site, packs), plain, "dark");
    expect(phase).toMatchObject({ font: "jakarta", preset: "Plain" });
    expect([phase.fontLight, phase.headingFont, phase.headingFontLight, phase.typography, phase.typographyLight]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    // And they go along, so a theme put on over the phase's is worn in them too.
    const fonted = themeWithPack(withOwnType(site, packs), darkOnly);
    expect(fonted).toMatchObject({ font: "rubik", headingFont: "bebas", own: { font: "jakarta" } });
    expect(themeWithPack({ ...base, font: "inter" as const }, darkOnly).own).toMatchObject({ font: "inter" });
  });

  it("aren't stored by a visitor putting a theme without them on, so the choice follows the site", () => {
    expect(wornType(plain, true)).toEqual({ font: null, headingFont: null, typography: null });
    expect(wornType(plain, false)).toEqual({ font: null, headingFont: null, typography: null });
    expect(wornType(worn, false)).toEqual({ font: "inter", headingFont: "oswald", typography: { headingCase: "normal" } });
    expect(wornType(darkOnly, false)).toEqual({ font: "rubik", headingFont: "bebas", typography: { headingWeight: "bold" } });
  });

  // #824's second try-out: a theme could only leave its type settings to
  // the site or change them, so none could ask for standard type on a site
  // set large. Its own, all standard, is `{}`, and isn't none.
  it("give way to a theme whose own type settings are all standard", () => {
    const large = { ...base, preset: "Plain", font: "inter" as const, typography: { textSize: "large" as const, numberFont: "spacemono" as const }, typographyLight: { textSize: "small" as const } };
    const standard: ThemePack = { ...plain, name: "Standard", typography: {} };
    const gallery = [...packs, standard];
    // Put on by a visitor, in both modes: standard, said, where leaving it out follows the site.
    expect(wornType(standard, true).typography).toBe("none");
    expect(wornType(standard, false).typography).toBe("none");
    expect(wornType(plain, true).typography).toBeNull();
    // Its light look alone can be: dark is left to the site.
    const lightOnly: ThemePack = { ...plain, name: "Light standard", typographyLight: {} };
    expect(wornType(lightOnly, false).typography).toBe("none");
    expect(wornType(lightOnly, true).typography).toBeNull();
    // As the site's default, for a phase of the schedule and on a board.
    expect(packType(large, standard)).toMatchObject({ typography: {}, typographyLight: undefined });
    expect(themeWithPack(withOwnType(large, gallery), standard)).toMatchObject({ typography: {}, own: { typography: { textSize: "large", numberFont: "spacemono" } } });
    expect(themeWithPack(withOwnType(large, gallery), standard).typographyLight).toBeUndefined();
    // And the site notes its own beside it, to have back.
    expect(recordOwnType({ ...large, ...packType(large, standard), preset: "Standard" }, large, standard, undefined).ownType).toMatchObject({ typography: { textSize: "large", numberFont: "spacemono" }, typographyLight: { textSize: "small" } });
  });
});
