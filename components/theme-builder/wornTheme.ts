import {
  colorSetsEqual,
  packDesign,
  packFont,
  packHeadingFont,
  packScene,
  packTypography,
  sceneFxEqual,
  semanticEqual,
  tunesEqual,
  wallpaperEqual,
  type ThemePack,
} from "@/lib/theme";
import { iconsEqual } from "@/lib/icon-style";
import { typographyEqual } from "@/lib/typography";
import { nameFromElsewhere, themeIcons, type CustomTheme } from "@/lib/prefs";
import type { LookValue } from "../prefs/useLook";
import type { Mode } from "../prefs/themeApply";

// Which theme a mode's look is, read from what's on the page: the builder
// marks its tiles by it, and My account names the look by it. Its own
// reading of what's stored called a theme that differed only by its font by
// the name of the one it was made from (#823).

// Whether a mode matches a site theme exactly: design, scene, colors, tune,
// fonts, type settings, icons, status colors and wallpaper (#328, #824, #832), light
// mode by the theme's own fonts and type where it has them (#1265). What
// the theme leaves out is the site's own (#1289), as when it's put on.
export function wearsPack(look: LookValue, p: ThemePack, mode: Mode): boolean {
  const dark = mode === "dark";
  return (
    look.designFor(mode) === packDesign(p, dark) &&
    look.sceneFor(mode) === packScene(p, dark) &&
    colorSetsEqual(look.colorsFor(mode), p[mode]) &&
    tunesEqual(look.tuneFor(mode), p.tune ?? null) &&
    sceneFxEqual(look.sceneFxFor(mode), null) &&
    look.fontFor(mode) === (packFont(p, dark) ?? look.ownFontFor(mode)) &&
    look.headingFontFor(mode) === (packHeadingFont(p, dark) ?? look.ownHeadingFontFor(mode)) &&
    typographyEqual(look.typographyFor(mode), packTypography(p, dark) ?? look.ownTypographyFor(mode)) &&
    // The site's icons are one set for both modes (#832), its default
    // theme's: a separate light theme is still the one its light mode wears.
    (hasPackIcons(look, p, mode) || (!dark && look.iconsFromSite(mode))) &&
    semanticEqual(look.statusFor(mode), (dark ? p.status : p.statusLight ?? p.status) ?? null) &&
    wallpaperEqual(look.wallpaperFor(mode), (dark ? p.wallpaper : p.wallpaperLight ?? p.wallpaper) ?? null)
  );
}

const hasPackIcons = (look: LookValue, p: ThemePack, mode: Mode) => iconsEqual(look.iconsFor(mode), p.icons ?? look.ownIconsFor(mode));

// Whether a mode has the density of a site theme that sets one (#1297). Not
// part of wearing it: a density chosen beside a theme stays when another
// theme is picked, so there's no look to lose, and the theme is still the
// one that's on. It's what tells two themes apart that differ by it alone,
// and a change that Undo takes back.
export const atPackDensity = (look: LookValue, p: ThemePack, mode: Mode): boolean =>
  p.density === undefined || look.densityFor(mode) === p.density;

// The site themes a mode is wearing: more than one where they're the same,
// and those with its icons, then those at its density, before others. A theme of your own that differs
// from a site theme by its density alone is the one worn, not both.
export function wornPacks(look: LookValue, packs: readonly ThemePack[], mode: Mode): ThemePack[] {
  const alike = packs.filter((p) => wearsPack(look, p, mode));
  const drawn = alike.filter((p) => hasPackIcons(look, p, mode));
  const worn = drawn.length > 0 ? drawn : alike;
  const exact = worn.filter((p) => atPackDensity(look, p, mode));
  if (exact.length > 0) return exact;
  return worn.length > 0 && look.customThemes.some((t) => wearsSaved(look, t, mode)) ? [] : worn;
}

// The name of the theme a mode's density is from (#1297): a site theme that
// sets one, or one of your own. Null where it's the site's, or chosen by
// itself.
export function densitySetBy(look: LookValue, packs: readonly ThemePack[], mode: Mode): string | null {
  const worn = wornPacks(look, packs, mode);
  if (worn.length > 0) return worn.find((p) => p.density && atPackDensity(look, p, mode))?.name ?? null;
  return look.customThemes.find((t) => wearsSaved(look, t, mode))?.name ?? null;
}

// The same of a theme of your own, which has every part, the density and
// the type settings too.
export function wearsSaved(look: LookValue, t: CustomTheme, mode: Mode): boolean {
  const dark = mode === "dark";
  return (
    look.designFor(mode) === (dark ? t.design : t.designLight) &&
    look.sceneFor(mode) === (dark ? t.scene : t.sceneLight) &&
    look.fontFor(mode) === (dark ? t.font : t.fontLight) &&
    colorSetsEqual(look.colorsFor(mode), t[mode]) &&
    tunesEqual(look.tuneFor(mode), dark ? t.tune : t.tuneLight) &&
    sceneFxEqual(look.sceneFxFor(mode), dark ? t.sceneFx : t.sceneFxLight) &&
    look.headingFontFor(mode) === ((dark ? t.headingFont : t.headingFontLight) ?? null) &&
    look.densityFor(mode) === ((dark ? t.density : t.densityLight) ?? "comfortable") &&
    typographyEqual(look.typographyFor(mode), dark ? t.typography : t.typographyLight) &&
    iconsEqual(look.iconsFor(mode), themeIcons(t, dark)) &&
    semanticEqual(look.statusFor(mode), (dark ? t.status : t.statusLight) ?? null) &&
    wallpaperEqual(look.wallpaperFor(mode), (dark ? t.wallpaper : t.wallpaperLight) ?? null)
  );
}

// The name of the theme a mode is wearing: a site theme, one of yours (kept
// here, or in another browser, #1051), or null where it's none of them.
export function wornTheme(look: LookValue, packs: readonly ThemePack[], mode: Mode): string | null {
  return (
    wornPacks(look, packs, mode)[0]?.name ??
    look.customThemes.find((t) => wearsSaved(look, t, mode))?.name ??
    (look.chosenFor(mode) ? nameFromElsewhere(look.lookNames, mode, look.customThemes) : null)
  );
}
