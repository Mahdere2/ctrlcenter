"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { useLookPrefs } from "../PrefsProvider";
import type { Mode } from "../prefs/themeApply";
import { useConfirm } from "../admin/Confirm";
import {
  BASE_THEMES,
  DEFAULT_SCENE_FX,
  newThemeEntryKey,
  resolveThemeGallery,
  colorSetsEqual,
  sceneFxEqual,
  uniquePackName,
} from "@/lib/theme";
import { derivePalette } from "@/lib/color";
import { goneFontNote } from "@/lib/fonts";
import { useUploadedFonts } from "@/components/UploadedFonts";
import type { ModeColors, Palette, SceneId, ThemePack } from "@/lib/theme";
import {
  decodeThemeCode,
  encodeThemeCode,
  nameFromElsewhere,
  newThemeId,
  packFromCustomTheme,
  parseThemesExport,
  sharedThemeHosts,
  siteThemeFromCustomTheme,
} from "@/lib/prefs";
import type { ColorParts, CustomTheme, Promote, SceneFxChoice, StatusChoice, ThemeColors, UnderPalettes } from "@/lib/prefs";
import { saveSettingsPatch } from "../admin/settingsApi";
import { apiErrorMessage } from "../admin/apiError";
import type { ThemeEntryConfig } from "@/lib/schema";
import { downloadJson } from "@/lib/download";
import { deepenForLight } from "../scenes/color";
import { DEFAULT_DRAFT, MODE_DEFAULTS } from "./constants";
import { isSheet } from "./sceneFamilies";
import { atPackDensity, lookLabel, paletteOf, recolored, refUnder, sceneFxUnder, solidRef, themeRef, wearsPack, wearsSaved, wornPacks, wornTheme } from "./wornTheme";

// The theme builder's state: the visitor-prefs actions it edits through, the
// color draft behind the pickers, the save/rename/import/promote flows and
// their status lines. One hook so every tab shares a single draft; each tab
// is its own component under ./theme-builder taking the result as `d`.
//
// `promote` is only passed for an admin session (see ThemeBuilder). `packs`
// are the site's themes, which a look in a palette's colors is one of.
const BOTH: readonly Mode[] = ["dark", "light"];
const alike = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function useThemeDraft(promote?: Promote, packs: readonly ThemePack[] = []) {
  const look = useLookPrefs();
  const uploaded = useUploadedFonts();
  const {
    designFor,
    setDesign,
    sceneFor,
    setScene,
    fontFor,
    defaultFontFor,
    setFont,
    tuneFor,
    setTune,
    sceneFxFor,
    setSceneFx,
    colorsFor,
    headingFontFor,
    setHeadingFont,
    densityFor,
    setDensity,
    typographyFor,
    defaultTypographyFor,
    setTypography,
    iconsFor,
    setIconPart,
    statusFor,
    setStatusColors,
    wallpaperFor,
    setWallpaper,
    applyPack,
    customThemes,
    activeLook,
    lookNames,
    activeAccent,
    under,
    colorPartsFor,
    wearColorParts,
    sceneFxAs,
    setBaseColors,
    setAccentOverride,
    saveNamedTheme,
    applyNamedTheme,
    captureTheme,
    adoptTheme,
    renameNamedTheme,
    deleteNamedTheme,
    importNamedThemes,
    resetTheme,
    resolvedMode,
    setPreviewMode,
    hydrated,
    chosenFor,
    visitorTheming,
  } = look;
  const confirm = useConfirm();

  // Always edit the mode that's actually on screen, so what you tweak is what you
  // see. The Editing toggle in the header switches modes by previewing them live
  // (see setPreviewMode) rather than keeping a separate, hidden edit target.
  const editMode = resolvedMode;

  // Scene swatches paint the accent over the previewed surface, so on light they
  // must deepen it the same way the real scenes do (prefs/themeApply / scenes/color)
  // — otherwise the swatch washes out while the live scene behind it pops.
  const sceneFrom =
    editMode === "light"
      ? `rgb(${deepenForLight(activeAccent.from)})`
      : activeAccent.from;
  const sceneTo =
    editMode === "light"
      ? `rgb(${deepenForLight(activeAccent.to)})`
      : activeAccent.to;

  // The preview is display-only and never persisted, so dropping it when the
  // builder unmounts returns the visitor to their saved Appearance mode the
  // moment they leave the page. A latest-value ref keeps this an unmount-only
  // cleanup that still calls the current setPreviewMode (whose identity changes
  // as theme state updates), so it applies the up-to-date look, not a stale one.
  const dropPreview = useRef(setPreviewMode);
  useEffect(() => {
    dropPreview.current = setPreviewMode;
  });
  useEffect(() => () => dropPreview.current(null), []);

  // Which theme a mode matches, so the tiles can show an active state
  // (#328). A pack is per mode; a saved theme is both, or with `only`, that
  // one: the line that says what each mode wears names a saved theme for a
  // mode still wearing it (#660).
  const packActive = (p: ThemePack, mode: Mode) => wearsPack(look, p, mode) && atPackDensity(look, p, mode);
  const savedActive = (t: CustomTheme, only?: Mode) => (only ? [only] : (["dark", "light"] as const)).every((mode) => wearsSaved(look, t, mode));
  const paletteActive = (p: Palette) => BOTH.every((mode) => paletteOf(colorsFor(mode), mode) === p);
  // The accent Gradient was asked for on while it was one color, whose second
  // is still to be picked.
  const accentKey = (mode: Mode, from: string, to: string) => `${mode} ${from} ${to}`.toLowerCase();
  const [asGradient, setAsGradient] = useState<string | null>(null);
  // Whether a mode's accent is one color, by choice or by its theme: a
  // palette with one accent of its own says nothing of that.
  const solidIn = (mode: Mode) => {
    const cs = colorsFor(mode);
    const worn = paletteOf(cs, mode)?.[mode];
    return cs.accentFrom.toLowerCase() === cs.accentTo.toLowerCase() && asGradient !== accentKey(mode, cs.accentFrom, cs.accentTo) && !(worn && worn.accentFrom === worn.accentTo);
  };
  // A palette as it goes on: with a Solid accent, of its first accent alone
  // (#937). It turned Solid back to Gradient without a word.
  const asWorn = (p: Palette): ModeColors => {
    const side = (mode: Mode) => (solidIn(mode) ? { ...p[mode], accentTo: p[mode].accentFrom } : p[mode]);
    return { dark: side("dark"), light: side("light") };
  };

  // The theme a palette is on, in a mode, for its name and for Undo (#937).
  const recoloredIn = (mode: Mode) => recolored(look, packs, mode);

  // What Undo puts back in a mode, and what the next palette goes over: what
  // was on when the palette was pressed, or after a reload, the theme it's
  // recognised as. A part no palette touched is left as it is now, as it may
  // have been changed by hand since. Null where there's no palette to undo.
  type Beneath = { was: ColorParts; theme: string | null; full: SceneFxChoice | null };
  function beneath(mode: Mode): Beneath | null {
    const now = colorPartsFor(mode);
    const known = under[mode];
    if (known) {
      const { was, put, theme } = known;
      return {
        theme,
        was: { ...was, sceneFx: alike(put.sceneFx, was.sceneFx) ? now.sceneFx : was.sceneFx, status: alike(put.status, was.status) ? now.status : was.status },
        // Set by hand since, it's what the next palette starts from.
        full: alike(now.sceneFx, put.sceneFx) ? known.full : now.sceneFx,
      };
    }
    const r = recoloredIn(mode);
    if (!r) return null;
    const fx = r.kind === "site" ? null : (r.sceneFx ?? "none");
    return {
      theme: refUnder(r),
      was: { colors: r.kind === "site" ? null : r.colors, accent: null, name: r.kind === "saved" ? r.name : undefined, sceneFx: fx, status: now.status },
      full: fx,
    };
  }
  // The scene's effects for a mode as they'd be with no palette. One that's
  // at just what the palette on it allows was turned down by it (#835).
  function fullFx(mode: Mode, scene: SceneId): SceneFxChoice | null {
    const known = beneath(mode);
    if (known) return known.full;
    const now = colorPartsFor(mode).sceneFx;
    const fx = sceneFxFor(mode);
    if (!fx || isSheet(scene) || paletteOf(colorsFor(mode), mode)?.intensity !== fx.intensity) return now;
    // Back to the site's own, unless the motion is one you chose.
    return fx.motion === DEFAULT_SCENE_FX.motion ? null : { ...fx, intensity: DEFAULT_SCENE_FX.intensity };
  }
  // A high contrast palette turns the scene down too, to no more than its own
  // intensity, and the next one gives that back (#835). A still sheet needs
  // no turning down (isSheet), and would be gone at 30%: it keeps its
  // strength under such a palette, and one chosen under it gets it back.
  function fxUnder(full: SceneFxChoice | null, mode: Mode, scene: SceneId, p?: Palette): SceneFxChoice | null {
    const fx = sceneFxAs(full, mode);
    const turned = sceneFxUnder(fx, scene, p);
    return sceneFxEqual(turned, fx) ? full : (turned ?? "none");
  }
  // Colors for both modes at once, a palette's or one built from an accent,
  // over what each mode wears.
  function wearPalette(colors: ModeColors, p?: Palette, status?: Record<Mode, StatusChoice>) {
    const parts: Partial<Record<Mode, ColorParts>> = {};
    const over: UnderPalettes = {};
    for (const mode of BOTH) {
      const now = colorPartsFor(mode);
      const known = under[mode];
      // Colors changed by hand since the last palette are a look of their
      // own, which this one is over.
      const byHand = known && !(alike(now.colors, known.put.colors) && alike(now.accent, known.put.accent));
      const full = fullFx(mode, sceneFor(mode));
      const { was, theme } = (!byHand && beneath(mode)) || { was: now, theme: themeRef(look, packs, mode) ?? solidRef(look, packs, mode) };
      const put: ColorParts = { colors: colors[mode], accent: null, sceneFx: fxUnder(full, mode, sceneFor(mode), p), status: status?.[mode] ?? now.status };
      parts[mode] = put;
      over[mode] = { was, theme, full, put };
    }
    wearColorParts(parts, over);
  }
  const applyPalette = (p: Palette) => wearPalette(asWorn(p), p);
  // The modes a palette comes off with `mode`'s: it went on both at once, so
  // the other too, unless that one has been changed since.
  const wearsPalette = (mode: Mode) => {
    const known = under[mode];
    return known ? alike(colorPartsFor(mode).colors, known.put.colors) : recoloredIn(mode) !== null;
  };
  const canUndoPalette = (mode: Mode) => {
    const b = beneath(mode);
    return !!b && !alike(colorPartsFor(mode), b.was);
  };
  // Takes a palette off again: the colors, the scene's strength and the
  // status colors as they were. `others` alone: the other mode's, where this
  // one is being put back whole.
  function takeOffPalette(mode: Mode, others = false) {
    if (!canUndoPalette(mode)) return;
    const parts: Partial<Record<Mode, ColorParts>> = {};
    for (const m of BOTH) {
      const b = (m === mode ? !others : wearsPalette(m)) ? beneath(m) : null;
      if (b) parts[m] = b.was;
    }
    wearColorParts(parts);
  }
  // Whether the palette is the only thing between a mode and this theme, so
  // taking it off has the theme back as it was, chosen or the site's.
  const onlyPalette = (t: ThemePack | CustomTheme, mode: Mode) => {
    const r = recoloredIn(mode);
    if (!r || !colorSetsEqual(r.colors, t[mode])) return false;
    return "id" in t ? wearsSaved(look, t, mode, r.palette) : wearsPack(look, t, mode, r.palette) && atPackDensity(look, t, mode);
  };
  function chooseScene(scene: SceneId, mode: Mode) {
    const p = BASE_THEMES.find(paletteActive);
    // Only between a sheet and a scene that isn't one: from one scene to
    // another, the strength is as it was left.
    const turns = p?.intensity !== undefined && isSheet(scene) !== isSheet(sceneFor(mode));
    const full = turns ? fullFx(mode, sceneFor(mode)) : null;
    setScene(scene, mode);
    if (!turns) return;
    const sceneFx = fxUnder(full, mode, scene, p);
    const known = under[mode];
    if (known) wearColorParts({ [mode]: { ...colorPartsFor(mode), sceneFx } }, { [mode]: { ...known, full, put: { ...known.put, sceneFx } } });
    else setSceneFx(sceneFx, mode);
  }

  const [draft, setDraft] = useState<ThemeColors>(DEFAULT_DRAFT);
  const [name, setName] = useState("");
  // Saving a theme can fail when the browser blocks local storage (private
  // mode, quota); say so instead of a button that silently does nothing.
  const [saveFailed, setSaveFailed] = useState(false);
  // Which saved theme's card is showing its inline rename field (null = none).
  const [renamingId, setRenamingId] = useState<string | null>(null);
  // The outcome of the last import, shown in the Your-themes section.
  const [importStatus, setImportStatus] = useState<string | null>(null);
  // Outcome of the last "set as site theme" (admin only), same treatment.
  const [promoteStatus, setPromoteStatus] = useState<string | null>(null);
  const [promoting, setPromoting] = useState(false);
  // Outcome of the last "add to site themes" (admin only, #334).
  const [galleryStatus, setGalleryStatus] = useState<string | null>(null);
  const [addingToGallery, setAddingToGallery] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Whether the accent editor shows one color well or a from→to pair. Solid is
  // just a gradient with two equal stops, so this is purely a UI simplification
  // for the common "I want one color" case: read off the accent, which a
  // reload brings in after the first draw (#937: it said Gradient, with two
  // of the same color), unless Gradient was asked for on that very accent.
  const accentStyle: "gradient" | "solid" =
    activeAccent.from.toLowerCase() === activeAccent.to.toLowerCase() && asGradient !== accentKey(editMode, activeAccent.from, activeAccent.to) ? "solid" : "gradient";

  // Keep the pickers in sync with the edit mode's colorset. Background/text come
  // from the active look's chosen-mode variant (or that mode's defaults when
  // there's no custom look yet); activeAccent resolves for the edit mode too.
  useEffect(() => {
    const cs = activeLook ? activeLook[editMode] : null;
    const dflt = MODE_DEFAULTS[editMode];
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft({
      background: cs?.background ?? dflt.background,
      foreground: cs?.foreground ?? dflt.foreground,
      accentFrom: activeAccent.from,
      accentTo: activeAccent.to,
    });
  }, [activeLook, editMode, activeAccent]);

  // Auto-pair (#332): a whole palette from the accent being edited — surfaces
  // tinted toward its hue, ink and the second stop fitted for contrast, and
  // the status colors to match — for both modes at once, applied like a
  // palette tile so it's one undoable step.
  function autoPair(hueShift?: number) {
    const derived = derivePalette(draft.accentFrom, hueShift === undefined ? {} : { hueShift });
    wearPalette({ dark: derived.dark, light: derived.light }, undefined, { dark: derived.status, light: derived.statusLight });
  }

  // Sharing as text (#329): the current look as a code on the clipboard, a
  // pasted code (or link) adopted into the saved list and applied, and a
  // /account#theme=<code> link (or an older /you or /settings one) handled once on arrival. Status lines sit in
  // the Your-themes section like the file import's.
  const [codeStatus, setCodeStatus] = useState<string | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  // A saved theme is copied as it's saved, not as the look on screen,
  // which may be changed and unsaved (#660); else the look on screen, under
  // the name being typed, or "Shared look".
  async function copyCode(saved?: CustomTheme) {
    const theme = saved ?? captureTheme(name.trim() || "Shared look", newThemeId());
    const code = encodeThemeCode(theme);
    try {
      await navigator.clipboard.writeText(code);
      setCodeStatus(
        saved
          ? `Copied “${saved.name}” as a code — paste it into another browser's theme builder.`
          : "Copied this look as a code — paste it into another browser's theme builder."
      );
    } catch {
      // No clipboard (plain HTTP, denied): show the code to copy by hand.
      setPasteText(code);
      setPasteOpen(true);
      setCodeStatus("Couldn't reach the clipboard — the code is in the box below, ready to copy.");
    }
  }
  function takeCode(text: string): boolean {
    const theme = decodeThemeCode(text);
    if (!theme) {
      setCodeStatus("That isn't a theme code.");
      return false;
    }
    const adopted = adoptTheme(theme);
    // An uploaded font stays with the site it's on (#825).
    const gone = [theme.font, theme.fontLight, theme.headingFont, theme.headingFontLight, theme.typography?.numberFont, theme.typographyLight?.numberFont].some((f) => goneFontNote(f, uploaded));
    setCodeStatus(
      adopted
        ? `Applied “${adopted.name}”${adopted.id === theme.id ? " and saved it to your themes" : ""}.${gone ? " It uses a font uploaded where it was made, which isn't here, so the standard one shows." : ""}`
        : "Couldn't save the theme — your browser is blocking local storage (private mode or full storage)."
    );
    return !!adopted;
  }
  function pasteCode() {
    if (takeCode(pasteText)) {
      setPasteText("");
      setPasteOpen(false);
    }
  }
  // The link form: offered once the stored look has hydrated (this hook's
  // own mount effect runs before PrefsProvider's, when the saved list is
  // still the empty SSR state and would be clobbered), through latest-value
  // refs so the adopt sees the loaded list, and cleared from the address bar
  // first so a reload doesn't offer it again. Nothing is applied or saved
  // until the visitor accepts (#413): a code can carry a wallpaper hosted
  // anywhere, and once saved that image loads on every page view and reports
  // each visit to its host, so the prompt names such a host.
  const takeCodeRef = useRef(takeCode);
  useEffect(() => {
    takeCodeRef.current = takeCode;
  });
  function offerLink(hash: string) {
    const theme = decodeThemeCode(hash);
    if (!theme) {
      setCodeStatus("That link doesn't carry a theme code.");
      return;
    }
    const hosts = sharedThemeHosts(theme, window.location.host);
    const message =
      "It will be saved to your themes and applied in this browser, replacing your current look." +
      (hosts.length > 0
        ? ` It uses a wallpaper hosted at ${hosts.join(" and ")}, which will see this browser load it on every page.`
        : "");
    void confirm({
      title: `Apply the theme “${theme.name}” from this link?`,
      message,
      confirmLabel: "Apply and save",
    }).then((ok) => {
      if (ok) takeCodeRef.current(hash);
      else setCodeStatus("Left your look as it was.");
    });
  }
  const offerLinkRef = useRef(offerLink);
  useEffect(() => {
    offerLinkRef.current = offerLink;
  });
  const linkTaken = useRef(false);
  useEffect(() => {
    if (!hydrated || linkTaken.current || visitorTheming !== "all") return;
    const hash = window.location.hash;
    if (!hash.startsWith("#theme=")) return;
    linkTaken.current = true;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    // The URL is the external system here; what follows is the outcome of
    // reading it, once.
    offerLinkRef.current(hash);
  }, [hydrated, visitorTheming]);

  function updateBase(key: "background" | "foreground", value: string) {
    const next = { ...draft, [key]: value };
    setDraft(next);
    setBaseColors(next.background, next.foreground, editMode === "dark");
  }

  function updateAccent(key: "accentFrom" | "accentTo", value: string) {
    const next =
      accentStyle === "solid"
        ? { ...draft, accentFrom: value, accentTo: value }
        : { ...draft, [key]: value };
    setDraft(next);
    // Two ends that meet while one is being picked are still two.
    if (accentStyle === "gradient") setAsGradient(accentKey(editMode, next.accentFrom, next.accentTo));
    setAccentOverride({ from: next.accentFrom, to: next.accentTo }, editMode);
  }

  function chooseAccentStyle(style: "gradient" | "solid") {
    setAsGradient(style === "gradient" ? accentKey(editMode, activeAccent.from, activeAccent.to) : null);
    // Collapsing to solid keeps the start color; going back to gradient brings
    // a palette's second color back, and else changes nothing until an end
    // color is picked.
    if (style === "gradient" && solidIn(editMode)) {
      const p = paletteOf(colorsFor(editMode), editMode)?.[editMode];
      if (p) setAccentOverride({ from: p.accentFrom, to: p.accentTo }, editMode);
    }
    if (style === "solid" && draft.accentFrom !== draft.accentTo) {
      const next = { ...draft, accentTo: draft.accentFrom };
      setDraft(next);
      setAccentOverride({ from: next.accentFrom, to: next.accentTo }, editMode);
    }
  }

  async function saveTheme() {
    const trimmed = name.trim();
    if (!trimmed) return;
    // Saving under a name that's already taken updates that theme in place
    // (after confirming) rather than piling up a second copy under one name.
    const existing = customThemes.find(
      (t) => t.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      const ok = await confirm({
        title: `Update “${existing.name}”?`,
        message:
          "A saved theme with this name already exists — its saved look will be replaced with the one on screen now.",
        confirmLabel: "Update",
      });
      // Declined: keep the typed name so they can rename before saving.
      if (!ok) return;
    }
    // Captures the full current look — both modes' design, scene, font and
    // colors — so it restores as two complete, independent themes.
    const saved = saveNamedTheme(name, existing?.id);
    setSaveFailed(!saved);
    if (saved) setName("");
  }

  // Commit an inline rename. An empty field leaves the saved name untouched; a
  // failed write surfaces the same storage-blocked notice the save path uses.
  // RenameField suppresses the commit on an Escape cancel, so this only runs on
  // a real commit.
  // `next` comes trimmed from RenameField.
  function commitRename(id: string, next: string) {
    if (next) setSaveFailed(!renameNamedTheme(id, next));
    setRenamingId(null);
  }

  // Two saved themes can share a name — saves before 1.9.3 could, and an
  // import still can (it skips only exact copies) — so flag it, keeping Save's
  // update-in-place unambiguous (#144).
  const nameCounts = new Map<string, number>();
  for (const t of customThemes) {
    const key = t.name.trim().toLowerCase();
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }
  const hasDuplicateNames = [...nameCounts.values()].some((n) => n > 1);

  // Snapshot a saved theme into the site default every visitor sees (#142).
  // The field mapping lives in lib/prefs.ts (siteThemeFromCustomTheme), where
  // a test pins it against the settings schema. The API is admin-gated; the
  // button only renders when the server said this session is an admin.
  async function promoteTheme(t: CustomTheme) {
    if (!promote || promoting) return;
    const ok = await confirm({
      title: `Make “${t.name}” the site theme?`,
      message:
        "This look becomes the default every visitor sees, in both light " +
        "and dark. It's a copy — later edits to this saved theme won't " +
        "follow — and visitors' own customizations still apply on top.",
      confirmLabel: "Set site theme",
    });
    if (!ok) return;
    setPromoting(true);
    try {
      await saveSettingsPatch(
        { theme: siteThemeFromCustomTheme(t, promote.siteMode, promote.own) },
        { fallback: "Couldn't set the site theme." }
      );
      setPromoteStatus(`“${t.name}” is now the site theme.`);
    } catch (e) {
      setPromoteStatus(
        e instanceof Error ? e.message : "Couldn't set the site theme."
      );
    } finally {
      setPromoting(false);
    }
  }

  // Put a saved theme in the site's theme gallery (#334), as a theme of the
  // admin's own every visitor can pick: both modes' design, scene and
  // colors, and its tune, fonts, status colors and wallpapers. A copy — later
  // edits to the saved theme don't follow; the Themes tab edits the gallery
  // one. The whole gallery is read and written back, as the admin Themes tab
  // does, with the name made unique among the packs.
  async function addToGallery(t: CustomTheme) {
    if (!promote || addingToGallery) return;
    const ok = await confirm({
      title: `Add “${t.name}” to the site's themes?`,
      message:
        "Every visitor can then pick it in their theme builder, and it can be " +
        "edited in Admin → Themes. It's a copy — later edits to this saved " +
        "theme won't follow.",
      confirmLabel: "Add to site themes",
    });
    if (!ok) return;
    setAddingToGallery(true);
    try {
      const res = await fetch("/api/themes");
      if (!res.ok) throw new Error("Couldn't read the site's themes.");
      const entries = (await res.json()) as ThemeEntryConfig[];
      const gallery = resolveThemeGallery(entries);
      const stored: ThemeEntryConfig[] = gallery.map((r) =>
        r.entry ? { ...r.entry, key: r.key, builtin: r.builtin } : { key: r.key, builtin: r.builtin }
      );
      const pack = packFromCustomTheme(t);
      const name = uniquePackName(pack.name, gallery.map((r) => r.pack.name));
      stored.push({ key: newThemeEntryKey(), ...pack, name });
      const put = await fetch("/api/themes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(stored),
      });
      if (!put.ok) {
        const data = await put.json().catch(() => null);
        throw new Error(apiErrorMessage(data, "Couldn't add it to the site's themes."));
      }
      setGalleryStatus(
        name === pack.name
          ? `“${name}” is now one of the site's themes.`
          : `Added as “${name}” (a site theme already had that name).`
      );
    } catch (e) {
      setGalleryStatus(e instanceof Error ? e.message : "Couldn't add it to the site's themes.");
    } finally {
      setAddingToGallery(false);
    }
  }

  // Download the saved themes as a JSON file the visitor can carry to another
  // browser (or back it up).
  function exportThemes() {
    downloadJson("ctrlcenter-themes.json", customThemes);
  }

  async function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset first so picking the same file again still fires onChange.
    e.target.value = "";
    if (!file) return;
    let themes: CustomTheme[] = [];
    try {
      themes = parseThemesExport(JSON.parse(await file.text()));
    } catch {
      // Not JSON at all — treated the same as a file with no themes in it.
      themes = [];
    }
    if (themes.length === 0) {
      setImportStatus("That file doesn't contain any saved themes.");
      return;
    }
    const added = importNamedThemes(themes);
    if (added === null) {
      setImportStatus(
        "Couldn't import — your browser is blocking local storage (private mode or full storage)."
      );
    } else if (added === 0) {
      setImportStatus("Those themes are already saved.");
    } else {
      setImportStatus(`Imported ${added} theme${added === 1 ? "" : "s"}.`);
    }
  }

  return {
    // Whether the stored look has loaded (#745): until then, the mode on
    // screen is known only to the inline theme script, so what's chosen
    // for, and what's worn, aren't claimed.
    hydrated,
    chosenFor,
    designFor,
    setDesign,
    sceneFor,
    setScene: chooseScene,
    fontFor,
    defaultFontFor,
    setFont,
    tuneFor,
    setTune,
    sceneFxFor,
    setSceneFx,
    colorsFor,
    headingFontFor,
    setHeadingFont,
    densityFor,
    setDensity,
    typographyFor,
    defaultTypographyFor,
    setTypography,
    iconsFor,
    setIconPart,
    statusFor,
    setStatusColors,
    wallpaperFor,
    setWallpaper,
    applyPack,
    customThemes,
    activeAccent,
    applyNamedTheme,
    deleteNamedTheme,
    saveNamedTheme,
    renameNamedTheme,
    packActive,
    wornPacks: (mode: Mode) => wornPacks(look, packs, mode),
    wornTheme: (mode: Mode) => wornTheme(look, packs, mode),
    // The theme a mode is, in a palette's colors (#937), and what the look
    // goes by: a theme, one in a palette's colors, or null.
    recolored: recoloredIn,
    // Whether a mode's look is one that's lost once another is put over it:
    // yours, and no theme's here, on screen or under a palette that Undo
    // takes off (#937).
    ownLook: (mode: Mode) => chosenFor(mode) && (under[mode]?.theme === null || (themeRef(look, packs, mode) === null && recoloredIn(mode) === null)),
    takeOffPalette,
    onlyPalette,
    // Whether Undo can put back a mode's look as it was before a palette, and
    // the palette its colors are.
    canUndoPalette,
    paletteOn: (mode: Mode) => paletteOf(colorsFor(mode), mode),
    asWorn,
    lookLabel: (mode: Mode) => lookLabel(look, packs, mode),
    savedActive,
    // The saved theme a mode wears that another browser keeps (#1051).
    nameFromElsewhere: (mode: Mode) => nameFromElsewhere(lookNames, mode, customThemes),
    paletteActive,
    applyPalette,
    resetTheme,
    setPreviewMode,
    confirm,
    editMode,
    sceneFrom,
    sceneTo,
    draft,
    name,
    setName,
    saveFailed,
    renamingId,
    setRenamingId,
    importStatus,
    promoteStatus,
    promoting,
    galleryStatus,
    addingToGallery,
    codeStatus,
    pasteOpen,
    setPasteOpen,
    pasteText,
    setPasteText,
    copyCode,
    pasteCode,
    autoPair,
    fileInputRef,
    accentStyle,
    updateBase,
    updateAccent,
    chooseAccentStyle,
    saveTheme,
    commitRename,
    hasDuplicateNames,
    promoteTheme,
    addToGallery,
    exportThemes,
    handleImportFile,
  };
}

export type ThemeDraft = ReturnType<typeof useThemeDraft>;
