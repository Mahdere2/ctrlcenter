// The admin's theme gallery (#290 split, #334).
import type { ThemeEntryConfig } from "../schema";
import { followGallery, galleryPacks } from "../site-theme";
import { mutate, readConfigInternal } from "./store";

// The gallery entries as stored. Pair with resolveThemePacks() (lib/theme.ts)
// to get the packs visitors actually see, or resolveThemeGallery() for all.
export async function getThemeOverrides(): Promise<ThemeEntryConfig[]> {
  return (await readConfigInternal()).themes;
}

// Replace the whole gallery (the admin Themes editor sends every entry at
// once; a reset entry carries no fields of its own). The site's copy of a theme
// it wears takes the edits to it in the same write: sent by the page after
// this one, they were lost when the page was left first, and the site and its
// theme stayed apart from then on (#937).
export async function setThemeOverrides(
  themes: ThemeEntryConfig[]
): Promise<ThemeEntryConfig[]> {
  return mutate((config) => {
    config.settings.theme = followGallery(config.settings.theme, galleryPacks(config.themes), galleryPacks(themes));
    config.themes = themes;
    return config.themes;
  });
}
