"use client";

import { useCallback, useRef, useState } from "react";
import {
  loadThemes,
  saveThemes,
  saveDesign,
  saveScene,
  saveFont,
  saveTune,
  saveSceneFx,
  saveHeadingFont,
  densityNow,
  saveDensity,
  wearDensity,
  saveTypography,
  themeIcons,
  saveWallpaper,
  newThemeId,
  sanitizeCustomTheme,
  themeName,
  THEME_NAME_MAX,
  UNTITLED,
  type HeadingChoice,
  type WallpaperChoice,
  type TuneChoice,
  type SceneFxChoice,
  type StatusChoice,
  type TypographyChoice,
  type IconsChoice,
  type CustomTheme,
  type AccentOverrides,
  type ModePair,
  GONE_REF,
  savedRef,
} from "@/lib/prefs";
import { uniquePackName } from "@/lib/theme";
import type {
  ColorSet,
  Density,
  DesignId,
  ModeColors,
  SceneFx,
  SceneId,
  SemanticColors,
  Tune,
  Wallpaper,
} from "@/lib/theme";
import type { FontId } from "@/lib/fonts";
import { iconsEqual, type IconStyle } from "@/lib/icon-style";
import type { Typography } from "@/lib/typography";
import { overrideFor, resolveAccent, type Accent, type Mode } from "./themeApply";
import { storeLook, type LookState, type UpdateLook } from "./lookState";

// A theme's content, id excluded — field by field, not JSON of the whole
// object, so the key can't silently start depending on key insertion order
// across the places themes are built. Imports de-dupe on it.
function themeKey(t: CustomTheme): string {
  const colorKey = (c: ColorSet) => [c.background, c.foreground, c.accentFrom, c.accentTo];
  return JSON.stringify([
    t.name,
    t.design,
    t.scene,
    t.font,
    t.designLight,
    t.sceneLight,
    t.fontLight,
    colorKey(t.dark),
    colorKey(t.light),
    t.tune ?? null,
    t.tuneLight ?? null,
    t.sceneFx ?? null,
    t.sceneFxLight ?? null,
    t.headingFont ?? null,
    t.headingFontLight ?? null,
    t.density ?? null,
    t.densityLight ?? null,
    typographyKey(t.typography),
    typographyKey(t.typographyLight),
    iconsKey(t.icons),
    iconsKey(t.iconsLight),
    t.status ?? null,
    t.statusLight ?? null,
    t.wallpaper ?? null,
    t.wallpaperLight ?? null,
  ]);
}

// The same of its look alone, whatever it's called.
const lookKey = (t: CustomTheme) => themeKey({ ...t, name: "" });

// Whether two have one look, each as it's read from the browser: one that was
// just made can hold a part that the reading leaves out.
function sameLook(a: CustomTheme, b: CustomTheme): boolean {
  const [x, y] = [a, b].map((t) => sanitizeCustomTheme(JSON.parse(JSON.stringify(t))));
  return x !== null && y !== null && lookKey(x) === lookKey(y);
}

// A name for a theme put beside others: its own, or with a number after it
// where one of them has that.
const nameBeside = (name: string, list: readonly CustomTheme[]) => uniquePackName(name, list.map((t) => t.name), THEME_NAME_MAX);
const NUMBERED = new RegExp(`^${UNTITLED}( \\d+)?$`);
const numbered = (name: string, list: readonly CustomTheme[]) => (list.some((t) => t.name === name) ? nameBeside(UNTITLED, list) : name);

// A mode's type settings, part by part in one order (see themeKey).
function typographyKey(t: Typography | undefined) {
  return t ? [t.textSize ?? null, t.headingWeight ?? null, t.headingSpacing ?? null, t.headingCase ?? null, t.numberFont ?? null] : null;
}

function iconsKey(s: IconStyle | undefined) {
  return s ? [s.color ?? null, s.shape ?? null, s.size ?? null] : null;
}

// Whether `name` is what was left of `whole` when 40 characters of a name were
// kept: cut wherever that fell at first, and later between words, with a "…".
function wasCutTo(name: string, whole: string): boolean {
  if (whole.length <= 40 || name.length > 40) return false;
  return name.endsWith("…") ? name.length > 20 && whole.startsWith(name.slice(0, -1)) : name.length >= 39 && whole.startsWith(name);
}

// A list with more themes taken into it: those it has already, or that came
// twice, once. Ids differ by construction, so they're told by what's in them
// (themeKey). One it has with its name cut to 40 characters takes the whole
// name of the same theme (#1094), rather than having it beside it. `kept`:
// each theme as the list has it. `beside`: the cut names that one with their
// whole name was added beside, as the look was changed since (#1353).
// One that came without a name is numbered where that's taken (#1371), and is
// known by its look when it comes again.
function takeIn(list: readonly CustomTheme[], themes: readonly CustomTheme[]) {
  const next = [...list];
  const at = new Map(next.map((t, i) => [themeKey(t), i]));
  const untitled = new Map(next.flatMap((t, i) => (NUMBERED.test(t.name) ? [[lookKey(t), i] as const] : [])));
  const cut = new Map<string, number[]>();
  for (const [i, t] of list.entries()) if (t.name.endsWith("…") || t.name.length >= 39) cut.set(lookKey(t), [...(cut.get(lookKey(t)) ?? []), i]);
  const renamed: [from: string, to: string][] = [];
  const kept = themes.map((t) => {
    const key = themeKey(t);
    const nameless = NUMBERED.test(t.name);
    let i = at.get(key) ?? (nameless ? untitled.get(lookKey(t)) : undefined);
    if (i === undefined) {
      i = cut.get(lookKey(t))?.find((x) => next[x] === list[x] && wasCutTo(next[x].name, t.name));
      if (i === undefined) i = next.push(nameless ? { ...t, name: numbered(t.name, next) } : t) - 1;
      else {
        renamed.push([next[i].name, t.name]);
        next[i] = { ...next[i], name: t.name };
      }
      at.set(key, i);
    }
    return next[i];
  });
  const added = next.slice(list.length);
  const whole = [...added.map((t) => t.name), ...renamed.map(([, to]) => to)];
  const beside = next.slice(0, list.length).flatMap((t) => (whole.some((name) => wasCutTo(t.name, name)) ? [t.name] : []));
  return { list: next, added, renamed, kept, beside };
}

// The list with a theme in its own place, or at the end where it has none: a
// theme deleted elsewhere and saved over here is kept.
const putInto = (list: readonly CustomTheme[], theme: CustomTheme): CustomTheme[] =>
  list.some((t) => t.id === theme.id) ? list.map((t) => (t.id === theme.id ? theme : t)) : [...list, theme];

// Each part of a theme, by its name in the dark look, and in the light one.
// A part that isn't here is a type error. Icons are told apart by themeIcons.
type PartOfLook = Exclude<keyof CustomTheme, "id" | "name" | "light" | "icons" | `${string}Light`>;
const IN_LIGHT: Record<PartOfLook, keyof CustomTheme> = {
  design: "designLight",
  scene: "sceneLight",
  font: "fontLight",
  dark: "light",
  tune: "tuneLight",
  sceneFx: "sceneFxLight",
  headingFont: "headingFontLight",
  density: "densityLight",
  typography: "typographyLight",
  status: "statusLight",
  wallpaper: "wallpaperLight",
};

// How a theme's icons are kept (#832): one set, unless the modes have two.
const iconParts = (dark: IconStyle | null, light: IconStyle | null): Pick<CustomTheme, "icons" | "iconsLight"> => ({
  ...(dark ? { icons: dark } : {}),
  ...(iconsEqual(dark, light) ? {} : { iconsLight: light ?? {} }),
});

// A theme with its look in one mode from another, and the other mode's as it
// was (#1353).
function withLookOf(t: CustomTheme, from: CustomTheme, mode: Mode): CustomTheme {
  const { icons: _icons, iconsLight: _iconsLight, ...rest } = t;
  void _icons;
  void _iconsLight;
  const parts = (Object.keys(IN_LIGHT) as PartOfLook[]).map((part) => (mode === "dark" ? part : IN_LIGHT[part]));
  const icons = (m: Mode) => themeIcons(m === mode ? from : t, m === "dark");
  return { ...rest, ...Object.fromEntries(parts.map((part) => [part, from[part]])), ...iconParts(icons("dark"), icons("light")) };
}

// The visitor's saved (named) themes: the list itself and its CRUD — save the
// current look, restore one, rename, delete, import. The live look these read
// and write (colors, per-mode design/scene/font) stays in useLook and is
// passed in, so restoring a theme goes through the same state as any edit.
export function useSavedThemes({
  activeLook,
  seedColorSet,
  accentOverride,
  defaultAccent,
  resolveDesign,
  resolveScene,
  resolveFont,
  resolveTune,
  resolveSceneFx,
  applyThemeColors,
  update,
  paintChrome,
  renameLook,
  resolveHeading,
  resolveDensity,
  resolveTypography,
  resolveIcons,
  resolveStatus,
  resolveWallpaper,
}: {
  activeLook: ModeColors | null;
  seedColorSet: (dark: boolean) => ColorSet;
  accentOverride: AccentOverrides;
  defaultAccent: Accent;
  resolveDesign: (dark: boolean) => DesignId;
  resolveScene: (dark: boolean) => SceneId;
  resolveFont: (dark: boolean) => FontId;
  resolveTune: (dark: boolean) => Tune | null;
  resolveSceneFx: (dark: boolean) => SceneFx | null;
  applyThemeColors: (colors: ModeColors, mode?: Mode, from?: { ref: string; name?: string }) => void;
  // The look state's writer and the chrome paint (see useLook): both work
  // from the latest state, so a restore's parts are what they paint.
  update: UpdateLook;
  paintChrome: () => void;
  // The look's name follows a saved theme renamed, deleted or saved over
  // here (#1051): to the new name, or none when the theme is gone.
  renameLook: (from: string, to: string | null) => void;
  resolveHeading: (dark: boolean) => FontId | null;
  resolveDensity: (dark: boolean) => Density;
  resolveTypography: (dark: boolean) => Typography | null;
  resolveIcons: (dark: boolean) => IconStyle | null;
  resolveStatus: (dark: boolean) => SemanticColors | null;
  resolveWallpaper: (dark: boolean) => Wallpaper | null;
}) {
  const [customThemes, setCustomThemes] = useState<CustomTheme[]>([]);
  // Each theme as it was when the look here was made from it, where that's not
  // as the list has it (#1371): a rename or an import takes in what another tab
  // did to it since, which the next Save then didn't see.
  const madeFrom = useRef(new Map<string, CustomTheme>());

  const takeList = useCallback(
    (next: CustomTheme[]) => {
      for (const t of customThemes) if (!madeFrom.current.has(t.id)) madeFrom.current.set(t.id, t);
      setCustomThemes(next);
    },
    [customThemes]
  );
  // The list as a page loads it, with the look that's worn.
  const loadList = useCallback((list: CustomTheme[]) => {
    madeFrom.current.clear();
    setCustomThemes(list);
  }, []);

  // Persist-before-commit for every saved-themes mutation: a list that can't
  // be stored would vanish on reload, so state only advances (and true is only
  // returned) when the write lands.
  // Each starts from the list as it's stored now, not as it was drawn: one
  // that another tab or device had put there since, while a question was
  // open, was gone with the next save here (#1353).
  const commitThemes = useCallback(
    (next: CustomTheme[]) => {
      if (!saveThemes(next)) return false;
      takeList(next);
      return true;
    },
    [takeList]
  );

  // A theme's old name, once no theme kept here has it, isn't the look's
  // any more: a device that doesn't keep the theme would show a name
  // that's gone, and this one would call it "saved in another browser".
  const followName = useCallback(
    (from: string, next: CustomTheme[], to: string | null) => {
      if (from === to || next.some((t) => t.name === from)) return;
      renameLook(from, to);
    },
    [renameLook]
  );

  // Capture the current full look — both modes' design/scene/font, colors,
  // tune and scene effects — as a theme object, baking each mode's effective
  // accent into its colorset so it restores exactly as shown.
  const captureTheme = useCallback(
    (name: string, id: string): CustomTheme => {
      const look =
        activeLook ?? { dark: seedColorSet(true), light: seedColorSet(false) };
      const withAccent = (cs: ColorSet, dark: boolean): ColorSet => {
        const a = resolveAccent(overrideFor(accentOverride, dark), cs, defaultAccent);
        return { ...cs, accentFrom: a.from, accentTo: a.to };
      };
      const entry: CustomTheme = {
        id,
        name: themeName(name) || "Custom",
        design: resolveDesign(true),
        scene: resolveScene(true),
        font: resolveFont(true),
        designLight: resolveDesign(false),
        sceneLight: resolveScene(false),
        fontLight: resolveFont(false),
        dark: withAccent(look.dark, true),
        light: withAccent(look.light, false),
      };
      const tune = resolveTune(true);
      const tuneLight = resolveTune(false);
      if (tune) entry.tune = tune;
      if (tuneLight) entry.tuneLight = tuneLight;
      const fx = resolveSceneFx(true);
      const fxLight = resolveSceneFx(false);
      if (fx) entry.sceneFx = fx;
      if (fxLight) entry.sceneFxLight = fxLight;
      // Typography (#330): the heading face when one is set, the density
      // when it isn't the default.
      const heading = resolveHeading(true);
      const headingLight = resolveHeading(false);
      if (heading) entry.headingFont = heading;
      if (headingLight) entry.headingFontLight = headingLight;
      const density = resolveDensity(true);
      const densityLight = resolveDensity(false);
      if (density !== "comfortable") entry.density = density;
      if (densityLight !== "comfortable") entry.densityLight = densityLight;
      // Type settings (#824), when a mode's aren't all standard.
      const typography = resolveTypography(true);
      const typographyLight = resolveTypography(false);
      if (typography) entry.typography = typography;
      if (typographyLight) entry.typographyLight = typographyLight;
      // How icons are drawn (#832): one set, unless the modes wear two.
      Object.assign(entry, iconParts(resolveIcons(true), resolveIcons(false)));
      // Semantic colors (#331), when a mode has its own.
      const status = resolveStatus(true);
      const statusLight = resolveStatus(false);
      if (status) entry.status = status;
      if (statusLight) entry.statusLight = statusLight;
      // Wallpaper (#333), when a mode shows one.
      const wallpaper = resolveWallpaper(true);
      const wallpaperLight = resolveWallpaper(false);
      if (wallpaper) entry.wallpaper = wallpaper;
      if (wallpaperLight) entry.wallpaperLight = wallpaperLight;
      return entry;
    },
    [
      activeLook,
      seedColorSet,
      accentOverride,
      defaultAccent,
      resolveDesign,
      resolveScene,
      resolveFont,
      resolveTune,
      resolveSceneFx,
      resolveHeading,
      resolveDensity,
      resolveTypography,
      resolveIcons,
      resolveStatus,
      resolveWallpaper,
    ]
  );

  // Restore a saved theme: both modes' parts, then the colors (which paint
  // the look) and the chrome for whichever mode is displayed now. Both paints
  // read the latest state, which the update just made the theme's own — not
  // this render's, which would re-apply the old chrome, tune and effects
  // until a mode toggle or reload (#120, #329, #429). A theme restores
  // exactly as it was captured: a part it doesn't carry was the design as
  // drawn, the scene as designed, the standard status colors, the body font,
  // type as the app sets it or no wallpaper when it was saved, so each is cleared outright with its
  // sentinel rather than left to the site default (#395).
  // With a `mode`, in that look alone, and the other stays as it is (#1353).
  const applyTheme = useCallback(
    (t: CustomTheme, mode?: Mode) => {
      const inMode = <T,>(dark: T, light: T): Partial<ModePair<T>> => (mode ? { [mode]: mode === "dark" ? dark : light } : { dark, light });
      // As a site theme's is put on (#1297): what was there before comes
      // back with a theme that has none.
      const worn = (s: LookState) => {
        const now = densityNow(s);
        const { pair, before } = wearDensity(now.densities, now.densityBefore, inMode<Density | null>(t.density ?? "comfortable", t.densityLight ?? "comfortable"));
        return { densities: pair, densityBefore: before };
      };
      const next = update((s) => ({
        designs: { ...s.designs, ...inMode(t.design, t.designLight) },
        scenes: { ...s.scenes, ...inMode(t.scene, t.sceneLight) },
        fonts: { ...s.fonts, ...inMode(t.font, t.fontLight) },
        tunes: { ...s.tunes, ...inMode<TuneChoice>(t.tune ?? "none", t.tuneLight ?? "none") },
        sceneFxs: { ...s.sceneFxs, ...inMode<SceneFxChoice>(t.sceneFx ?? "none", t.sceneFxLight ?? "none") },
        headings: { ...s.headings, ...inMode<HeadingChoice>(t.headingFont ?? "body", t.headingFontLight ?? "body") },
        ...worn(s),
        typographies: { ...s.typographies, ...inMode<TypographyChoice>(t.typography ?? "none", t.typographyLight ?? "none") },
        icons: { ...s.icons, ...inMode<IconsChoice>(themeIcons(t, true) ?? "none", themeIcons(t, false) ?? "none") },
        statuses: { ...s.statuses, ...inMode<StatusChoice>(t.status ?? "none", t.statusLight ?? "none") },
        wallpapers: { ...s.wallpapers, ...inMode<WallpaperChoice>(t.wallpaper ?? "none", t.wallpaperLight ?? "none") },
      }));
      saveDesign(next.designs);
      saveScene(next.scenes);
      saveFont(next.fonts);
      saveTune(next.tunes);
      saveSceneFx(next.sceneFxs);
      saveHeadingFont(next.headings);
      saveDensity(next.densities, next.densityBefore);
      saveTypography(next.typographies);
      saveWallpaper(next.wallpapers);
      // With its name, for a device it isn't kept on (#1051). The icons and
      // status colors are stored with it, beside what they took the place of.
      applyThemeColors({ dark: t.dark, light: t.light }, mode, { ref: savedRef(t.id), name: t.name });
      paintChrome();
      const was = madeFrom.current.get(t.id);
      madeFrom.current.set(t.id, mode && was ? withLookOf(was, t, mode) : t);
    },
    [update, applyThemeColors, paintChrome]
  );

  const saveNamedTheme = useCallback(
    (name: string, overwriteId?: string, mode?: Mode) => {
      // Overwriting keeps the target's id (and its slot in the list); everything
      // else — name and both modes' parts — is recaptured fresh, exactly as a
      // new save would. With a `mode`, that look's parts alone: what the other
      // has on is another theme's, which this one didn't ask for (#1353).
      const list = loadThemes();
      const kept = overwriteId ? list.find((t) => t.id === overwriteId) : undefined;
      const listed = overwriteId ? customThemes.find((t) => t.id === overwriteId) : undefined;
      const known = (overwriteId && madeFrom.current.get(overwriteId)) || listed;
      const existing = kept ?? listed;
      // Renamed in another tab since, it keeps that name.
      const look = captureTheme(kept && name === listed?.name ? kept.name : name, overwriteId ?? newThemeId());
      let entry = existing && mode ? { ...withLookOf(existing, look, mode), name: look.name } : look;
      // Changed there too, and saved, it's no longer the theme this look was
      // made from: both are kept (#1371), where this one took the other's
      // place without a word. Not where only the half that isn't being saved
      // was changed, nor where both came to the same.
      if (kept && known && !sameLook(kept, mode ? withLookOf(kept, known, mode) : known) && !sameLook(kept, entry)) entry = { ...entry, id: newThemeId(), name: nameBeside(entry.name, list) };
      const next = putInto(list, entry);
      if (!commitThemes(next)) return null;
      if (existing && existing.id === entry.id) followName(existing.name, next, entry.name);
      // The look on screen is the theme now, on both modes, with nothing
      // under it (#937): this one, whatever else has the same look (#1197).
      // Every part of it, as when its tile is pressed (#1270): one left to
      // the site changed with the site's, and the look was the theme no
      // more.
      applyTheme(entry, existing && mode);
      return entry;
    },
    [customThemes, commitThemes, captureTheme, followName, applyTheme]
  );

  const applyNamedTheme = useCallback(
    (id: string, mode?: Mode) => {
      const t = customThemes.find((x) => x.id === id);
      if (t) applyTheme(t, mode);
    },
    [customThemes, applyTheme]
  );

  const deleteNamedTheme = useCallback(
    (id: string) => {
      const list = loadThemes();
      const gone = [...list, ...customThemes].find((t) => t.id === id);
      const next = list.filter((t) => t.id !== id);
      if (!commitThemes(next)) return false;
      if (!gone) return true;
      const names = update({}).lookNames;
      followName(gone.name, next, null);
      const ref = savedRef(id);
      // Where it was on as it was saved, its look stays, as the question
      // said, and isn't one to be asked about (#1353). Changed since, it's a
      // look of yours. Written only where it was on: another tab may have a
      // newer look.
      const s = update({});
      const after = (mode: Mode) => {
        const was = s.putOn[mode] ?? (names[mode] === gone.name && !next.some((t) => t.name === gone.name) ? ref : undefined);
        return was === ref ? (names[mode] === gone.name ? GONE_REF : undefined) : s.putOn[mode];
      };
      const [dark, light] = [after("dark"), after("light")];
      if (dark !== s.putOn.dark || light !== s.putOn.light) storeLook(update({ putOn: { dark, light } }));
      return true;
    },
    [customThemes, commitThemes, followName, update]
  );

  // Rename one saved theme in place, leaving the rest of its look untouched.
  const renameNamedTheme = useCallback(
    (id: string, name: string) => {
      const trimmed = themeName(name);
      const list = loadThemes();
      const was = [...list, ...customThemes].find((t) => t.id === id);
      if (!trimmed || !was) return false;
      const next = putInto(list, { ...was, name: trimmed });
      if (!commitThemes(next)) return false;
      followName(was.name, next, trimmed);
      return true;
    },
    [customThemes, commitThemes, followName]
  );

  // Take in themes, already sanitized, from a file, a code or a link (see
  // takeIn). Null where the list couldn't be stored.
  const commitTaken = useCallback(
    (themes: CustomTheme[]) => {
      const taken = takeIn(loadThemes(), themes);
      // Nothing new: the stored list is already correct, so that's a success,
      // not a storage failure.
      if (taken.added.length === 0 && taken.renamed.length === 0) takeList(taken.list);
      else if (!commitThemes(taken.list)) return null;
      for (const [from, to] of taken.renamed) followName(from, taken.list, to);
      return taken;
    },
    [takeList, commitThemes, followName]
  );
  const importNamedThemes = useCallback(
    (themes: CustomTheme[]) => {
      const taken = commitTaken(themes);
      return taken && { added: taken.added, renamed: taken.renamed.length, beside: taken.beside };
    },
    [commitTaken]
  );

  // Take in a theme from a code or link (#329): save it unless an identical
  // one is already saved, then apply it. Returns the theme now in the list,
  // with what it was added beside (takeIn), or null when it couldn't be
  // stored.
  const adoptTheme = useCallback(
    (t: CustomTheme): { theme: CustomTheme; beside: string[] } | null => {
      const taken = commitTaken([t]);
      const theme = taken?.kept[0];
      if (!theme) return null;
      applyTheme(theme);
      return { theme, beside: taken.beside };
    },
    [commitTaken, applyTheme]
  );

  return {
    customThemes,
    loadList,
    saveNamedTheme,
    applyTheme,
    applyNamedTheme,
    adoptTheme,
    renameNamedTheme,
    deleteNamedTheme,
    importNamedThemes,
  };
}
