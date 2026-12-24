// A day theme and a night theme by time of day (#336): which is current and
// when the next switch is, from sunrise and sunset at the site's weather
// location or from fixed times in the site's time zone. Pure, so the server
// resolves the first paint and the browser the switches after it, with the
// same answer.
import { sunTimes } from "./solar";
import { DEFAULT_FONT, type FontId } from "./fonts";
import { ICON_STYLE_KEYS, iconsEqual, normalizeIcons, sanitizeIcons, withIcons, type IconStyle } from "./icon-style";
import type { Density, ThemePack } from "./theme";
import { DEFAULT_DENSITY, packByRef, packDesign, packFont, packHeadingFont, packKey, packLightAccents, packScene, packTypography } from "./theme";
import { normalizeTypography, sanitizeTypography, typographyEqual, withTypography, TYPOGRAPHY_KEYS, type Typography } from "./typography";

export type ThemeSchedule = {
  enabled: boolean;
  mode: "sun" | "fixed";
  // Gallery pack names; empty = the site's usual theme for that phase.
  day: string;
  night: string;
  // "HH:MM" in the site's time zone, for fixed mode.
  dayStart: string;
  nightStart: string;
  // An appearance mode to go with each phase; unset = the site's.
  dayMode?: "system" | "light" | "dark";
  nightMode?: "system" | "light" | "dark";
};

export type SchedulePhase = "day" | "night";

export type ScheduleState = {
  phase: SchedulePhase;
  // Epoch ms of the next phase change, or null when none is in sight (a
  // polar day or night: re-checked at the next local midnight instead).
  nextSwitch: number | null;
};

const MS_PER_DAY = 86400000;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

type Parts = { y: number; m: number; d: number; h: number; min: number };

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
      });
    } catch {
      f = new Intl.DateTimeFormat("en-US", {
        timeZone: "UTC",
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
      });
    }
    formatters.set(timeZone, f);
  }
  return f;
}

// The wall-clock date and time at `timeZone` for an instant.
export function zonedParts(at: number, timeZone: string): Parts {
  const out: Parts = { y: 1970, m: 1, d: 1, h: 0, min: 0 };
  for (const p of formatter(timeZone).formatToParts(new Date(at))) {
    const v = parseInt(p.value, 10);
    if (p.type === "year") out.y = v;
    else if (p.type === "month") out.m = v;
    else if (p.type === "day") out.d = v;
    else if (p.type === "hour") out.h = v === 24 ? 0 : v;
    else if (p.type === "minute") out.min = v;
  }
  return out;
}

// The instant at which `timeZone` shows this wall-clock date and time. On a
// spring-forward gap the instant after it; on a fall-back repeat, the first.
// The time is tried with the zone's offset a day before and a day after,
// which covers any change on the day. In a gap neither fits, and the offset
// from before the gap puts it just after (#476); in a repeat both fit, and
// the earlier is the first. Two settling passes from one guess instead
// ended on whichever offset they reached second, so the answer depended on
// the zone.
export function zonedToUtc(p: Parts, timeZone: string): number {
  const asUtc = (q: Parts) => Date.UTC(q.y, q.m - 1, q.d, q.h, q.min);
  const wall = asUtc(p);
  const offsetAt = (t: number) => asUtc(zonedParts(t, timeZone)) - t;
  const fits = (t: number) => asUtc(zonedParts(t, timeZone)) === wall;
  const before = wall - offsetAt(wall - MS_PER_DAY);
  const after = wall - offsetAt(wall + MS_PER_DAY);
  if (fits(before) && fits(after)) return Math.min(before, after);
  if (fits(after)) return after;
  return before;
}

// The calendar date `days` away from a wall-clock date.
function shiftDate(p: Parts, days: number): Parts {
  const t = Date.UTC(p.y, p.m - 1, p.d + days);
  const d = new Date(t);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: 0, min: 0 };
}

function timeOn(p: Parts, hhmm: string, fallback: string): Parts {
  const m = TIME.exec(hhmm) ?? TIME.exec(fallback)!;
  return { ...p, h: parseInt(m[1], 10), min: parseInt(m[2], 10) };
}

type Event = { at: number; to: SchedulePhase };

// The phase now and the next switch, from the schedule's events around the
// current local date (yesterday's, today's and tomorrow's), so the answer is
// right across midnight, a DST change and the poles.
export function scheduleState(
  schedule: Pick<ThemeSchedule, "mode" | "dayStart" | "nightStart">,
  location: { latitude: number; longitude: number },
  timeZone: string,
  now: Date | number = Date.now()
): ScheduleState {
  const t = typeof now === "number" ? now : now.getTime();
  const today = zonedParts(t, timeZone);
  const events: Event[] = [];
  for (const offset of [-1, 0, 1]) {
    const date = shiftDate(today, offset);
    if (schedule.mode === "fixed") {
      events.push({ at: zonedToUtc(timeOn(date, schedule.dayStart, "07:00"), timeZone), to: "day" });
      events.push({ at: zonedToUtc(timeOn(date, schedule.nightStart, "19:00"), timeZone), to: "night" });
    } else {
      const sun = sunTimes(date.y, date.m, date.d, location.latitude, location.longitude);
      if (sun.kind === "normal") {
        events.push({ at: sun.sunrise, to: "day" });
        events.push({ at: sun.sunset, to: "night" });
      } else {
        // The whole local date is one phase, from its midnight.
        events.push({ at: zonedToUtc(date, timeZone), to: sun.day ? "day" : "night" });
      }
    }
  }
  events.sort((a, b) => a.at - b.at);
  let phase: SchedulePhase = "day";
  let found = false;
  for (const e of events) {
    if (e.at <= t) {
      phase = e.to;
      found = true;
    }
  }
  if (!found) phase = events[0]?.to === "day" ? "night" : "day";
  const next = events.find((e) => e.at > t && e.to !== phase);
  let nextSwitch = next ? next.at : null;
  // Nothing ahead (a polar stretch): look again at the next local midnight.
  if (nextSwitch === null) nextSwitch = zonedToUtc(shiftDate(today, 1), timeZone);
  if (nextSwitch - t > 2 * MS_PER_DAY) nextSwitch = t + 2 * MS_PER_DAY;
  return { phase, nextSwitch };
}

// The site's own fonts and type settings (#1289): what a theme that
// carries none of its own is worn in. The site's default theme brings its
// fonts and type settings into the site's, a look set as the site theme
// its own, and they leave with it. Which are the site's own is recorded
// beside what it wears (`ownType` in the site's theme), by every place
// that puts a look on the site or edits its type. Comparing the site's
// values with its theme's couldn't tell: not once the theme was deleted,
// nor a look that names no theme, nor one type setting changed in Site
// look, which made the theme's others the site's too.
// A config from before has no record, and neither has a site that wears
// its own: there it's worked out as it was. Where the site's value is the
// one its default theme carries (or, for light mode, a separate light
// theme's), it's that theme's, and the site's own is the shipped one;
// where it differs, it's the site's own.
// Every place a theme is put on goes by this: Site look and the theme
// editor (useSettingsDraft), the first run (SetupWizard), a look set as
// the site theme (siteThemeFromCustomTheme), the theme schedule and a
// board's theme (themeWithPack), a visitor putting one on (useLook), the
// no-flash script under "Themes only" (the `own` the layout sends it), My
// account's name for a look (wornTheme) and a theme's preview (PackPreview).
export type OwnType = {
  font: FontId;
  fontLight?: FontId;
  headingFont?: FontId;
  headingFontLight?: FontId;
  typography?: Typography;
  typographyLight?: Typography;
  // The density goes with them (#1297): a theme can bring one, and it leaves
  // with the theme as its type does.
  density?: Density;
  densityLight?: Density;
  // And how its icons are drawn (#832), one set for both modes.
  icons?: IconStyle;
};

export const OWN_TYPE_KEYS = ["font", "fontLight", "headingFont", "headingFontLight", "typography", "typographyLight", "density", "densityLight", "icons"] as const;

// A site theme, as far as its type goes: what it wears, the themes it
// names and its record of its own.
export type SiteType = OwnType & { preset?: string; presetLight?: string; ownType?: OwnType };

// Just these, without what's left out, as the record is kept.
function ownTypeOf(t: OwnType): OwnType {
  const out: OwnType = { font: t.font ?? DEFAULT_FONT };
  if (t.fontLight) out.fontLight = t.fontLight;
  if (t.headingFont) out.headingFont = t.headingFont;
  if (t.headingFontLight) out.headingFontLight = t.headingFontLight;
  if (t.typography) out.typography = t.typography;
  if (t.typographyLight) out.typographyLight = t.typographyLight;
  if (t.density) out.density = t.density;
  if (t.densityLight) out.densityLight = t.densityLight;
  if (t.icons) out.icons = t.icons;
  return out;
}

// Whether two come to the same type in both modes: a light font left out
// is dark's, a heading font left out is the text's, and light's type
// settings and density left out are dark's. So a look that names its light font is the
// same as a site whose light mode follows dark's, where the fonts agree.
export function ownTypeEqual(a: OwnType, b: OwnType): boolean {
  const faces = (t: OwnType) => {
    const light = t.fontLight ?? t.font;
    return [t.font, light, t.headingFont ?? t.font, t.headingFontLight ?? t.headingFont ?? light];
  };
  const x = faces(a);
  const y = faces(b);
  const air = (t: OwnType) => [t.density ?? DEFAULT_DENSITY, t.densityLight ?? t.density ?? DEFAULT_DENSITY];
  return x.every((f, i) => f === y[i]) && air(a).every((d, i) => d === air(b)[i]) && iconsEqual(a.icons, b.icons) && typographyEqual(a.typography, b.typography) && typographyEqual(a.typographyLight ?? a.typography, b.typographyLight ?? b.typography);
}

// The site's own, worked out from what it wears and what its themes carry:
// all there is to go by without a record.
function workedOutOwnType(theme: OwnType, dark: ThemePack | undefined, light: ThemePack | undefined): OwnType {
  // A value the themes gave is theirs, and the site's own is the shipped
  // one. What they gave light mode: a separate light theme's light look
  // whole; else the default theme's own light one, or none where it has a
  // dark one alone, light following that.
  const own = <K extends keyof OwnType>(k: K, given: boolean, theirs: OwnType[K], same: (a: OwnType[K], b: OwnType[K]) => boolean): OwnType[K] | undefined =>
    given && same(theme[k], theirs) ? undefined : theme[k];
  const is = <T>(a: T, b: T) => a === b;
  const type = (a: Typography | undefined, b: Typography | undefined) => typographyEqual(a, b);
  const lit = <T>(lightOne: T | undefined, own: T | undefined, darkOne: T | undefined): [boolean, T | undefined] =>
    light ? [true, lightOne] : [own !== undefined || darkOne !== undefined, own];
  const fontLight = lit(light && packFont(light, false), dark?.fontLight, dark?.font);
  const headingFontLight = lit(light && packHeadingFont(light, false), dark?.headingFontLight, dark?.headingFont);
  const typographyLight = lit(light && packTypography(light, false), dark?.typographyLight, dark?.typography);
  const densityLight = lit(light?.density, undefined, dark?.density);
  return {
    font: own("font", dark?.font !== undefined, dark?.font as FontId, is) ?? DEFAULT_FONT,
    headingFont: own("headingFont", dark?.headingFont !== undefined, dark?.headingFont, is),
    typography: own("typography", dark?.typography !== undefined, dark?.typography, type),
    fontLight: own("fontLight", fontLight[0], fontLight[1], is),
    headingFontLight: own("headingFontLight", headingFontLight[0], headingFontLight[1], is),
    typographyLight: own("typographyLight", typographyLight[0], typographyLight[1], type),
    density: own("density", dark?.density !== undefined, dark?.density, is),
    densityLight: own("densityLight", densityLight[0], densityLight[1], is),
    // One set for both modes, so only the default theme's can be the site's:
    // a separate light theme's icons are left out (lightPackType).
    icons: own("icons", dark?.icons !== undefined, dark?.icons, (a, b) => iconsEqual(a, b)),
  };
}

// The site's own fonts and type settings: its record of them, else worked
// out against the themes it names. `dark` and `light` say which those are
// where the gallery doesn't any more: a theme as it was before an edit to
// it, or before it was deleted.
export function siteOwnTypeFrom(theme: SiteType, dark: ThemePack | undefined, light: ThemePack | undefined): OwnType {
  if (!theme.ownType) return workedOutOwnType(theme, dark, light);
  const { density, densityLight, icons, ...own } = ownTypeOf(theme.ownType);
  // A record from before a theme could set the density (#1297) says nothing
  // of it, so it's worked out; one since then names it, the standard too.
  const air = density ? { density, densityLight } : workedOutOwnType(theme, dark, light);
  // The same of the icons (#832): a record names the site's own while it wears
  // others, `{}` where they're as the app draws them.
  const drawn = icons ?? workedOutOwnType(theme, dark, light).icons;
  return { ...own, density: air.density === DEFAULT_DENSITY ? undefined : air.density, densityLight: air.densityLight, icons: sanitizeIcons(drawn) ?? undefined };
}

export function siteOwnType(theme: SiteType, packs: readonly ThemePack[]): OwnType {
  return siteOwnTypeFrom(theme, theme.preset ? packByRef(packs, theme.preset) : undefined, theme.presetLight ? packByRef(packs, theme.presetLight) : undefined);
}

// A site theme with its record of its own fonts and type settings set, or
// taken off. It's kept while the site wears type that isn't its own, and
// also where a config without it would be read otherwise: a site whose own
// font is the very one its default theme carries, which working it out
// would take for the theme's. Else it's left out, so a site in its own
// type says nothing more. `dark` and `light` are the themes it names.
export function recordOwnType<T extends SiteType>(theme: T, own: OwnType, dark: ThemePack | undefined, light: ThemePack | undefined): T {
  const bare = { ...theme };
  delete bare.ownType;
  const kept = ownTypeOf(own);
  const same = ownTypeEqual(kept, bare) && ownTypeEqual(workedOutOwnType(bare, dark, light), kept);
  if (same) return bare;
  const record: OwnType = { ...kept, density: kept.density ?? DEFAULT_DENSITY };
  if (sanitizeIcons(kept.icons)) record.icons = kept.icons;
  else if (sanitizeIcons(bare.icons)) record.icons = {};
  else delete record.icons;
  return { ...bare, ownType: record };
}

// The site's own after an edit on Site look, which changes one setting in
// both: what the site wears (`before` to `after`) and its own. A font is
// the one field; of the type settings it's the one part (the text size, a
// heading setting, the number font), so a theme's other parts stay the
// theme's, and leave with it. Light mode's parting from dark's, or
// following it again, is the own's too.
export function editedOwnType(own: OwnType, before: OwnType, after: OwnType): OwnType {
  const out: OwnType = { ...own };
  if (after.font !== before.font) out.font = after.font;
  for (const k of ["fontLight", "headingFont", "headingFontLight"] as const) if (after[k] !== before[k]) out[k] = after[k];
  const parts = (was: Typography | undefined, now: Typography | undefined): Typography | null => {
    const a = normalizeTypography(was);
    const b = normalizeTypography(now);
    const patch: Record<string, unknown> = {};
    for (const k of TYPOGRAPHY_KEYS) if (a[k] !== b[k]) patch[k] = b[k];
    return Object.keys(patch).length > 0 ? (patch as Typography) : null;
  };
  const dark = parts(before.typography, after.typography);
  if (dark) out.typography = withTypography(own.typography, dark) ?? undefined;
  if (after.typographyLight === undefined) {
    if (before.typographyLight !== undefined) out.typographyLight = undefined;
  } else {
    const light = parts(before.typographyLight ?? before.typography, after.typographyLight);
    if (light || before.typographyLight === undefined) out.typographyLight = withTypography(own.typographyLight ?? own.typography, light ?? {}) ?? {};
  }
  // Site look has one Density for both modes. Pressing the one it shows
  // changes nothing, however that one is written.
  const air = (t: OwnType) => t.density ?? DEFAULT_DENSITY;
  if (air(after) !== air(before) || (after.densityLight ?? air(after)) !== (before.densityLight ?? air(before))) {
    out.density = after.density;
    out.densityLight = after.densityLight;
  }
  // Of the icons, the one part changed, as a type setting is.
  const drawn = normalizeIcons(before.icons);
  const now = normalizeIcons(after.icons);
  const changed: Record<string, unknown> = {};
  for (const k of ICON_STYLE_KEYS) if (drawn[k] !== now[k]) changed[k] = now[k];
  if (Object.keys(changed).length > 0) out.icons = withIcons(own.icons, changed as IconStyle) ?? undefined;
  return out;
}

// What a separate light theme gives light mode, over the site's own: its
// light look's fonts and type settings, else the site's own for light, as
// a visitor putting it on their light mode gets (wornType). The site's own
// are written the way a site theme holds light's: left out where light
// then has what dark wears, the text's font named for the headings where
// dark's heading font would otherwise stand in, `{}` for standard under a
// dark mode that isn't, and the standard density named under another. Not
// its icons (#832): the site has one set for both modes, its default theme's.
export function lightPackType(
  own: OwnType,
  pack: ThemePack,
  dark: { font: FontId; headingFont?: FontId; typography?: Typography; density?: Density }
): Pick<OwnType, "fontLight" | "headingFontLight" | "typographyLight" | "densityLight"> {
  const font = own.fontLight ?? own.font;
  const heading = own.headingFontLight ?? own.headingFont;
  const type = own.typographyLight ?? own.typography;
  const fontLight = packFont(pack, false) ?? (font === dark.font ? undefined : font);
  const density = pack.density ?? own.densityLight ?? own.density ?? DEFAULT_DENSITY;
  return {
    fontLight,
    headingFontLight: packHeadingFont(pack, false) ?? (heading === dark.headingFont ? undefined : (heading ?? fontLight ?? dark.font)),
    typographyLight: packTypography(pack, false) ?? (typographyEqual(type, dark.typography) ? undefined : (type ?? {})),
    densityLight: density === (dark.density ?? DEFAULT_DENSITY) ? undefined : density,
  };
}

// The site theme with its own fonts and type settings beside it (`own`),
// where they aren't the ones it has: the page and the no-flash script wear
// a theme without its own in them. Left out where they're the same, so a
// site whose fonts are its own sends nothing more.
export function withOwnType<T extends SiteType>(theme: T, packs: readonly ThemePack[]): T & { own?: OwnType } {
  const own = siteOwnType(theme, packs);
  return ownTypeEqual(own, theme) ? theme : { ...theme, own };
}

// What putting a theme on sets for a mode's fonts and type settings: its
// own, or null where it leaves them to the site, whose own it's then worn in
// (useLook's restOf, themePaint.readStored) as they are that day. Its type
// settings can be all standard (`{}`): that's a choice of standard, "none",
// not one left to the site.
export function wornType(pack: ThemePack, dark: boolean): { font: FontId | null; headingFont: FontId | null; typography: Typography | "none" | null } {
  const type = packTypography(pack, dark);
  return {
    font: packFont(pack, dark) ?? null,
    headingFont: packHeadingFont(pack, dark) ?? null,
    typography: type ? (sanitizeTypography(type) ?? "none") : null,
  };
}

// A site theme's fonts and type settings with a pack's over them (#373,
// #824, #1265): the pack's own where it carries them, with light mode's
// where it has those; what it leaves out is the site's own (siteOwnType),
// light mode's too. A pack that sets dark's alone has light follow it. And
// its density (#1297) and its icons (#832), which are for both.
export function packType(theme: OwnType, pack: ThemePack) {
  return {
    font: pack.font ?? theme.font,
    fontLight: pack.fontLight ?? (pack.font ? undefined : theme.fontLight),
    headingFont: pack.headingFont ?? theme.headingFont,
    headingFontLight: pack.headingFontLight ?? (pack.headingFont ? undefined : theme.headingFontLight),
    typography: pack.typography ?? theme.typography,
    typographyLight: pack.typographyLight ?? (pack.typography ? undefined : theme.typographyLight),
    density: pack.density ?? theme.density,
    densityLight: pack.density ? undefined : theme.densityLight,
    icons: pack.icons ?? theme.icons,
  };
}

// The site theme with a gallery pack applied for a phase (#336): the pack's
// design, scene, colors and parts for both modes, over the rest of the site
// theme (scene effects…), and a mode for the phase when set. A pack without
// fonts, type settings or a density of its own takes the site's own (siteOwnType),
// as a visitor applying it does (#373, #395, #824). An unknown pack leaves the
// theme as it is.
export function themeWithPack<
  T extends {
    mode: "system" | "light" | "dark";
    design: string;
    scene: string;
    font: string;
    fontLight?: string;
    headingFont?: string;
    headingFontLight?: string;
    typography?: Typography;
    typographyLight?: Typography;
    density?: string;
    densityLight?: string;
    icons?: IconStyle;
    accentFrom: string;
    accentTo: string;
    own?: OwnType;
  },
>(theme: T, pack: ThemePack | undefined, mode?: "system" | "light" | "dark"): T & { own?: OwnType } {
  if (!pack) return mode && mode !== theme.mode ? { ...theme, mode } : theme;
  const sameLight = (a: string, b: string) => (a === b ? undefined : b);
  // The site's own fonts and type settings go along (`own`), so a theme a
  // visitor puts on over this one is worn in them, not in this pack's.
  const t = theme as unknown as OwnType;
  const own: OwnType = theme.own ?? {
    font: t.font,
    fontLight: t.fontLight,
    headingFont: t.headingFont,
    headingFontLight: t.headingFontLight,
    typography: t.typography,
    typographyLight: t.typographyLight,
    density: t.density,
    densityLight: t.densityLight,
    icons: t.icons,
  };
  return {
    ...theme,
    own,
    mode: mode ?? theme.mode,
    preset: packKey(pack),
    presetLight: undefined,
    design: pack.design,
    scene: pack.scene,
    designLight: sameLight(pack.design, packDesign(pack, false)),
    sceneLight: sameLight(pack.scene, packScene(pack, false)),
    accentFrom: pack.dark.accentFrom,
    accentTo: pack.dark.accentTo,
    ...packLightAccents(pack),
    background: pack.dark.background,
    foreground: pack.dark.foreground,
    backgroundLight: pack.light.background,
    foregroundLight: pack.light.foreground,
    tune: pack.tune,
    tuneLight: undefined,
    ...packType(own, pack),
    status: pack.status,
    statusLight: pack.statusLight,
    wallpaper: pack.wallpaper,
    wallpaperLight: pack.wallpaperLight,
  };
}
