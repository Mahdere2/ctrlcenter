import { settingsSchema, type Settings } from "./schema";
import { DEFAULT_THEME_NAME, THEME_PACKS, packByRef, packKey, type ThemePack } from "./theme";

// Which of the gallery's themes the site gives everyone.

type SiteLook = Settings["theme"];

// What a theme replaces of the site's look, its type, density and icons
// aside, which are the site's own and come back (siteOwnType).
const SHIPPED = settingsSchema.parse({}).theme;
const LOOK_PARTS = [
  "design", "designLight", "scene", "sceneLight", "accentFrom", "accentTo", "accentFromLight", "accentToLight",
  "background", "foreground", "backgroundLight", "foregroundLight", "tune", "tuneLight", "sceneIntensity", "sceneMotion",
  "sceneIntensityLight", "sceneMotionLight", "status", "statusLight", "wallpaper", "wallpaperLight",
] as const;

// Whether it's the look a new install starts in, which names no theme.
export const isShippedLook = (theme: SiteLook): boolean =>
  LOOK_PARTS.every((k) => JSON.stringify(theme[k]) === JSON.stringify(SHIPPED[k]));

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

export function siteThemeKey(theme: SiteLook, packs: readonly ThemePack[]): string | undefined {
  const pack = siteThemePack(theme, packs);
  return pack && packKey(pack);
}
