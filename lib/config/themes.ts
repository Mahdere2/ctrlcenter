// The admin's theme gallery (#290 split, #334).
import type { ListPatch } from "../list-patch";
import { MAX_THEMES, type Config, type ThemeEntryConfig } from "../schema";
import { followGallery, galleryPacks } from "../site-theme";
import { resolveThemeGallery } from "../theme";
import { applyGalleryPatch } from "../theme-patch";
import { mutate, readConfigInternal } from "./store";

// The gallery entries as stored. Pair with resolveThemePacks() (lib/theme.ts)
// to get the packs visitors actually see, or resolveThemeGallery() for all.
export async function getThemeOverrides(): Promise<ThemeEntryConfig[]> {
  return (await readConfigInternal()).themes;
}

export class ThemeNameTakenError extends Error {}

// A theme given a built-in one's name (#1302), which the admin's own pages
// refuse, as the two can't be told apart: its name, or null. One that's stored
// so already still takes its other edits. Two of your own alike aren't minded
// here: two tabs can each have added a "New theme".
function takenName(before: ThemeEntryConfig[], after: ThemeEntryConfig[]): string | null {
  const plain = (name: string) => name.trim().toLowerCase();
  const was = new Map(resolveThemeGallery(before).map((r) => [r.key, plain(r.pack.name)]));
  const now = resolveThemeGallery(after);
  const builtins = new Map(now.filter((r) => r.builtin !== undefined && plain(r.pack.name) === plain(r.builtin)).map((r) => [plain(r.pack.name), r.key]));
  const wrong = now.find((r) => {
    const name = plain(r.pack.name);
    return (builtins.get(name) ?? r.key) !== r.key && was.get(r.key) !== name;
  });
  return wrong ? wrong.pack.name : null;
}

// The site's copy of a theme it wears takes the edits to it in the same write:
// sent by the page after this one, they were lost when the page was left
// first, and the site and its theme stayed apart from then on (#937).
function store(config: Config, themes: ThemeEntryConfig[]): ThemeEntryConfig[] {
  const taken = takenName(config.themes, themes);
  if (taken !== null) throw new ThemeNameTakenError(`Another theme is called “${taken}”.`);
  config.settings.theme = followGallery(config.settings.theme, galleryPacks(config.themes), galleryPacks(themes));
  config.themes = themes;
  return config.themes;
}

// Replace the whole gallery (a reset entry carries no fields of its own).
export async function setThemeOverrides(themes: ThemeEntryConfig[]): Promise<ThemeEntryConfig[]> {
  return mutate((config) => store(config, themes));
}

export class TooManyThemesError extends Error {}

// Change the themes a patch names, and leave the rest as they're stored: the
// Themes page sent the whole list as it had it, so a second tab undid what the
// first had changed (#1346). A list already past the limit, from a file, can
// still be edited and trimmed.
export async function patchThemes(patch: ListPatch<ThemeEntryConfig & { key: string }>): Promise<ThemeEntryConfig[]> {
  return mutate((config) => {
    const themes = applyGalleryPatch(config.themes, patch);
    if (themes.length > MAX_THEMES && themes.length > galleryPacks(config.themes).length)
      throw new TooManyThemesError(`A site can have ${MAX_THEMES} themes, and all of them are in use.`);
    return store(config, themes);
  });
}
