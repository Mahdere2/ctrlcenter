import { settingsSchema, type Settings, type ThemeEntryConfig } from "./schema";
import { DEFAULT_DENSITY, DEFAULT_THEME_NAME, THEME_PACKS, isRenewed, packBefore, packByRef, packDesign, packKey, packLightAccents, packScene, resolveThemeGallery, type ThemePack } from "./theme";
import { iconsEqual, type IconStyle } from "./icon-style";
import { lightPackType, packType, recordOwnType, siteOwnType, siteOwnTypeFrom, type OwnType } from "./theme-schedule";
import { typographyEqual, type Typography } from "./typography";

// Which of the gallery's themes the site gives everyone, and the site's copy
// of it: put on from Site look, and kept in step with the gallery.

type SiteLook = Settings["theme"];

// What a theme replaces of the site's look, its type, density and icons
// aside, which are the site's own and come back (siteOwnType).
const SHIPPED = settingsSchema.parse({}).theme;
const LOOK_PARTS = [
  "design", "designLight", "scene", "sceneLight", "accentFrom", "accentTo", "accentFromLight", "accentToLight",
  "background", "foreground", "backgroundLight", "foregroundLight", "tune", "tuneLight", "sceneIntensity", "sceneMotion",
  "sceneIntensityLight", "sceneMotionLight", "status", "statusLight", "wallpaper", "wallpaperLight",
] as const;

const LIGHT_PARTS = LOOK_PARTS.filter((k) => k.endsWith("Light"));

// Whether it's the look a new install starts in, which names no theme. What
// light mode wears is another theme's where it has one of its own.
export const isShippedLook = (theme: SiteLook): boolean =>
  LOOK_PARTS.every((k) => (theme.presetLight && LIGHT_PARTS.includes(k)) || JSON.stringify(theme[k]) === JSON.stringify(SHIPPED[k]));

// Whether a gallery's Default theme still looks as it ships: once an admin
// has changed it, a new install's look isn't it any more.
const stock = THEME_PACKS.find((p) => p.name === DEFAULT_THEME_NAME)!;
const isStock = (pack: ThemePack) =>
  (pack.builtin ?? pack.name) === DEFAULT_THEME_NAME &&
  [...new Set([...Object.keys(pack), ...Object.keys(stock)])].every(
    (k) => k === "name" || k === "key" || k === "builtin" || JSON.stringify(pack[k as keyof ThemePack]) === JSON.stringify(stock[k as keyof ThemePack])
  );

// The site's theme, for its tile's tag (#937) and its name: the one the admin
// chose, the Default theme on a new install, and none where the look is the
// admin's own. The tag stayed on Default whatever the site wore.
export const siteThemePack = (theme: SiteLook, packs: readonly ThemePack[]): ThemePack | undefined =>
  packByRef(packs, theme.preset) ?? (!theme.preset && isShippedLook(theme) ? packs.find(isStock) : undefined);

// The theme an admin's search for "palette" opens: the site's, or the
// gallery's first where the site wears a look of the admin's own.
export const paletteTheme = (theme: SiteLook, packs: readonly ThemePack[]): string | undefined => siteThemeKey(theme, packs) ?? (packs[0] && packKey(packs[0]));

export function siteThemeKey(theme: SiteLook, packs: readonly ThemePack[]): string | undefined {
  const pack = siteThemePack(theme, packs);
  return pack && packKey(pack);
}

// The same for the tiles people pick from, with whether the site has it as it
// was before an update (#1381): the tag said it was the site's, over a picture
// of what the site doesn't wear (#1371).
export type SiteThemeTile = { key: string; before: boolean };
export function siteThemeTile(theme: SiteLook, packs: readonly ThemePack[]): SiteThemeTile | undefined {
  const key = siteThemeKey(theme, packs);
  return key === undefined ? undefined : { key, before: siteBefore(theme, packs).theme !== undefined };
}

// A theme as the site default: record it as the preset and copy its
// concrete design/scene/colors into the theme fields the layout actually reads.
// This seeds BOTH modes from the one pack (dark parts + the pack's own light
// surfaces and light accent, #725) and clears any separate light-mode
// override, so light follows dark unless the admin diverges it.
// Packs are picked and recorded by their gallery key (#446), so renaming
// one keeps it selected.
export function withDefaultTheme(theme: SiteLook, pack: ThemePack, packs: readonly ThemePack[]): SiteLook {
  // Over the site's own fonts and type settings, not the ones the theme
  // before this brought (#823, #1289): those leave with it. The site's
  // own are kept beside what it wears while the two differ (`ownType`),
  // so this holds after a reload, after the theme is deleted, and for
  // a look that names no theme.
  const own = siteOwnType(theme, packs);
  const next: SiteLook = {
    ...theme,
    preset: packKey(pack),
    presetLight: undefined,
    ...defaultParts(pack, own),
    tuneLight: undefined,
    sceneIntensity: undefined,
    sceneMotion: undefined,
    sceneIntensityLight: undefined,
    sceneMotionLight: undefined,
  };
  return recordOwnType(next, own, pack, undefined);
}

// What a theme gives the site as its default.
function defaultParts(pack: ThemePack, own: OwnType) {
  return {
    design: pack.design,
    scene: pack.scene,
    accentFrom: pack.dark.accentFrom,
    accentTo: pack.dark.accentTo,
    background: pack.dark.background,
    foreground: pack.dark.foreground,
    tune: pack.tune,
    status: pack.status,
    wallpaper: pack.wallpaper,
    // A pack's own light design/scene (#334), else light follows dark.
    designLight: pack.designLight,
    sceneLight: pack.sceneLight,
    ...packLightAccents(pack),
    backgroundLight: pack.light.background,
    foregroundLight: pack.light.foreground,
    statusLight: pack.statusLight,
    wallpaperLight: pack.wallpaperLight,
    // A pack's fonts when it carries them (#330); else the site's own,
    // the heading font as well as the body font (#471). Light mode's are
    // the pack's own where it has them (#1265); where it has dark ones
    // alone light follows those, and under a pack with none the site's
    // own light ones stand, though a separate light theme's go with it.
    // Its type settings the same (#824). One rule with the theme
    // schedule's (packType in lib/theme-schedule.ts).
    // And its density (#1297), else the site's own.
    ...packType(own, pack),
  };
}

// The themes whose look from before an update the site still has, as its
// default and as light mode's own (#1381): chosen before it, each is kept as it
// was, which nothing said, and choosing the theme again wasn't possible, as
// it's the one that's chosen.
export function siteBefore(theme: SiteLook, packs: readonly ThemePack[]): { theme?: ThemePack; light?: ThemePack } {
  const had = (ref: string | undefined, design: string | undefined, dark: boolean) => {
    const pack = packByRef(packs, ref);
    const old = pack && packBefore(pack);
    // Not a light mode whose card is one of the theme's own, which no update changed.
    return old && design === packDesign(old, dark) && design !== packDesign(pack, dark) ? pack : undefined;
  };
  return { theme: had(theme.preset, theme.design, true), light: had(theme.presetLight, theme.designLight, false) };
}

// And that theme as it is now, on a press: the card the update gave it, and
// the icons unless the site has some of its own. All else stays as it is.
export function withLookNow(theme: SiteLook, packs: readonly ThemePack[], which: "theme" | "light"): SiteLook {
  const pack = siteBefore(theme, packs)[which];
  if (!pack) return theme;
  const own = siteOwnType(theme, packs);
  const next: SiteLook = which === "light" ? { ...theme, designLight: packDesign(pack, false) } : { ...theme, design: pack.design, ...(own.icons ? {} : { icons: packType(own, pack).icons }) };
  return recordOwnType(next, own, packByRef(packs, theme.preset), packByRef(packs, theme.presetLight));
}

// The other way round: the themes whose new look the site has, and that theme
// as it was before the update, on a press. Chosen again after another, a theme
// came back with its new cards for the whole site, and nothing said so or had
// the earlier ones back.
export function siteRenewed(theme: SiteLook, packs: readonly ThemePack[]): { theme?: ThemePack; light?: ThemePack } {
  const has = (ref: string | undefined, design: string | undefined, dark: boolean) => {
    const pack = packByRef(packs, ref);
    return pack && isRenewed(pack) && design === packDesign(pack, dark) ? pack : undefined;
  };
  return { theme: has(theme.preset, theme.design, true), light: has(theme.presetLight, theme.designLight, false) };
}
export function withLookBefore(theme: SiteLook, packs: readonly ThemePack[], which: "theme" | "light"): SiteLook {
  const pack = siteRenewed(theme, packs)[which];
  const old = pack && packBefore(pack);
  if (!old) return theme;
  const own = siteOwnType(theme, packs);
  const next: SiteLook = which === "light" ? { ...theme, designLight: packDesign(old, false) } : { ...theme, design: old.design, icons: packType(own, old).icons };
  return recordOwnType(next, own, packByRef(packs, theme.preset), packByRef(packs, theme.presetLight));
}

// Light mode in a wholly independent look (design + scene + surfaces) from a
// theme of its own, or, with none, back to the default's: the light surfaces
// are seeded from that theme again.
export function withLightTheme(theme: SiteLook, pack: ThemePack | undefined, packs: readonly ThemePack[]): SiteLook {
  const darkPack = packByRef(packs, theme.preset);
  const own = siteOwnType(theme, packs);
  if (pack) {
    const next: SiteLook = { ...theme, presetLight: packKey(pack), ...lightParts(pack, own, theme), sceneIntensityLight: undefined, sceneMotionLight: undefined };
    return recordOwnType(next, own, darkPack, pack);
  }
  // A light pack's fonts and type settings go with it, or light keeps
  // them rather than following dark (#471): back to what the default
  // theme gives light mode over the site's own (#1265, #824, #1289),
  // its own light ones or the site's. Under a look that names no
  // theme, light follows the look's dark ones where those aren't the
  // site's own, and has the site's own light ones where they are.
  const light: Pick<OwnType, "fontLight" | "headingFontLight" | "typographyLight" | "densityLight"> = darkPack ? packType(own, darkPack) : theme.ownType ? {} : own;
  const next: SiteLook = {
    ...theme,
    presetLight: undefined,
    designLight: darkPack?.designLight,
    sceneLight: darkPack?.sceneLight,
    // The dark theme's own light accent (#725), else light follows dark.
    ...(darkPack ? packLightAccents(darkPack) : { accentFromLight: undefined, accentToLight: undefined }),
    backgroundLight: darkPack?.light.background,
    foregroundLight: darkPack?.light.foreground,
    tuneLight: undefined,
    sceneIntensityLight: undefined,
    sceneMotionLight: undefined,
    fontLight: light.fontLight,
    headingFontLight: light.headingFontLight,
    typographyLight: light.typographyLight,
    densityLight: light.densityLight,
    statusLight: darkPack?.statusLight,
    wallpaperLight: darkPack?.wallpaperLight,
  };
  return recordOwnType(next, own, darkPack, undefined);
}

// What a theme gives the site's light mode as its own.
const lightParts = (pack: ThemePack, own: OwnType, dark: SiteLook) => ({
  designLight: packDesign(pack, false),
  sceneLight: packScene(pack, false),
  // The light theme's own accent (#725), not the dark one's.
  accentFromLight: pack.light.accentFrom,
  accentToLight: pack.light.accentTo,
  backgroundLight: pack.light.background,
  foregroundLight: pack.light.foreground,
  tuneLight: pack.tune,
  // Its light look's fonts and type settings, and the site's own
  // where it has none (#1289): not the default theme's, which light
  // took by following dark.
  ...lightPackType(own, pack, dark),
  statusLight: pack.statusLight ?? pack.status,
  wallpaperLight: pack.wallpaperLight ?? pack.wallpaper,
});

// Every theme of a gallery as stored, the hidden ones too.
export const galleryPacks = (entries: readonly ThemeEntryConfig[]): ThemePack[] => resolveThemeGallery([...entries]).map((r) => r.pack);

// The site's look once the gallery has changed (#587): its copy of a theme it
// wears, as its default or as light mode's own, takes the edits to it.
export function followGallery(theme: SiteLook, was: readonly ThemePack[], now: readonly ThemePack[]): SiteLook {
  const edited = (prev: ThemePack | undefined) => {
    const next = prev && now.find((p) => packKey(p) === packKey(prev));
    return next && JSON.stringify(next) !== JSON.stringify(prev) ? next : undefined;
  };
  const dark = siteThemePack(theme, was);
  const light = packByRef(was, theme.presetLight);
  const darkNow = edited(dark);
  const lightNow = edited(light);
  let out = theme;
  if (dark && darkNow) out = theme.preset ? followDefault(out, dark, darkNow, light) : isStock(darkNow) ? out : nameDefault(out, darkNow, light, now);
  if (light && lightNow) out = followLight(out, light, lightNow, darkNow ?? dark);
  return out;
}

// The Default theme on a new install, whose look names none: it's named once
// that theme is edited, and the site wears it as edited. Light mode keeps a
// theme of its own.
function nameDefault(theme: SiteLook, next: ThemePack, light: ThemePack | undefined, packs: readonly ThemePack[]): SiteLook {
  const out = withDefaultTheme(theme, next, packs);
  if (!light) return out;
  const own = siteOwnType(theme, packs);
  const held = theme as Record<string, unknown>;
  const lit = Object.fromEntries(Object.keys({ ...out, ...theme }).filter((k) => k.endsWith("Light")).map((k) => [k, held[k]]));
  return recordOwnType({ ...out, ...lit, ...lightNamed(theme, out) }, own, next, light);
}

// Light mode another theme's, and one of its fonts, its type settings or its
// density left out because it had what dark wore: it's named once dark takes
// one of its own, or it would follow that.
function lightNamed(was: SiteLook, dark: Partial<SiteLook>): Partial<SiteLook> {
  const other = (k: "font" | "headingFont" | "typography" | "density") => k in dark && !sameValue(k, dark[k], was[k]);
  const out: Partial<SiteLook> = {};
  if (other("font") && was.fontLight === undefined) out.fontLight = was.font;
  if ((other("headingFont") || other("font")) && was.headingFontLight === undefined) out.headingFontLight = was.headingFont ?? was.fontLight ?? was.font;
  if (other("typography") && was.typographyLight === undefined) out.typographyLight = was.typography ?? {};
  if (other("density") && was.densityLight === undefined) out.densityLight = was.density ?? DEFAULT_DENSITY;
  return out;
}

const sameValue = (k: string, a: unknown, b: unknown) =>
  k === "typography" || k === "typographyLight"
    ? (k === "typography" || (a === undefined) === (b === undefined)) && typographyEqual(a as Typography | undefined, b as Typography | undefined)
    : k === "icons"
      ? iconsEqual(a as IconStyle | undefined, b as IconStyle | undefined)
      : JSON.stringify(a) === JSON.stringify(b);

// The fields an edit changed, where the site still holds what the theme had.
// One since set differently (another font on Site look) is left as it is.
// `before`: what the theme gave a site before an update gave it another look,
// where that's what this one has kept (#1381).
function followed(held: Record<string, unknown>, was: Record<string, unknown>, now: Record<string, unknown>, before?: Record<string, unknown>, skip: (k: string) => boolean = () => false) {
  const patch: Record<string, unknown> = {};
  for (const k of Object.keys(now)) {
    if (skip(k) || !(sameValue(k, held[k], was[k]) || (before && sameValue(k, held[k], before[k]))) || sameValue(k, now[k], was[k])) continue;
    patch[k] = now[k];
  }
  return patch;
}

const COLORS = ["accentFrom", "accentTo", "background", "foreground", "backgroundLight", "foregroundLight"] as const;

// The site's default theme edited. Light mode's fields are left alone while
// light mode is another theme's (presetLight): they're that theme's, and
// where neither theme has one (status colors, a wallpaper, light fonts, type
// settings) the site's empty field equals this theme's old empty one, and an
// edit to this theme's light look would write over the other's (#824).
function followDefault(theme: SiteLook, prev: ThemePack, next: ThemePack, light: ThemePack | undefined): SiteLook {
  // The site's own, against the theme as it was.
  const own = siteOwnTypeFrom(theme, prev, light);
  const held = theme as Record<string, unknown>;
  // Its fonts and type settings over the site's own (#1289): what the
  // theme gave the site before the edit, and what it gives it now. So
  // one it stops carrying goes back to the site's own, and its first
  // font takes effect, which a field-by-field copy of the theme's own
  // missed: the site held its own font there, not the theme's none.
  const was: Record<string, unknown> = defaultParts(prev, own);
  const now: Record<string, unknown> = defaultParts(next, own);
  const old = packBefore(prev);
  const before = old && theme.design === old.design ? defaultParts(old, own) : undefined;
  const patch = followed(held, was, now, before, (k) => !!theme.presetLight && k.endsWith("Light"));
  // Light mode's accent was left behind by edits before 3.9 (#937), so where
  // the rest of the colors are the theme's, it's the theme's again.
  if (!theme.presetLight && COLORS.every((k) => sameValue(k, held[k], was[k]))) Object.assign(patch, packLightAccents(next));
  if (theme.presetLight) Object.assign(patch, lightNamed(theme, patch));
  // Recorded even where the site looks the same: given the very density
  // or font the site has as its own, the theme would be taken to have
  // brought it (#1297).
  return ifChanged(theme, recordOwnType({ ...theme, ...patch }, own, next, light));
}

// Light mode's own theme edited (#937).
function followLight(theme: SiteLook, prev: ThemePack, next: ThemePack, dark: ThemePack | undefined): SiteLook {
  const own = siteOwnTypeFrom(theme, dark, prev);
  const old = packBefore(prev);
  const before = old && theme.designLight === packDesign(old, false) ? lightParts(old, own, theme) : undefined;
  const patch = followed(theme as Record<string, unknown>, lightParts(prev, own, theme), lightParts(next, own, theme), before);
  return ifChanged(theme, recordOwnType({ ...theme, ...patch }, own, dark, next));
}

const ifChanged = (was: SiteLook, now: SiteLook): SiteLook => ([...new Set([...Object.keys(was), ...Object.keys(now)])].every((k) => JSON.stringify(was[k as keyof SiteLook]) === JSON.stringify(now[k as keyof SiteLook])) ? was : now);
