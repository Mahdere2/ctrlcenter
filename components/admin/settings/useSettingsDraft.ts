"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Audience, AlertType, Board, BoardVisibility, Integration, KioskView, Settings, SettingsInput, WidgetInstance } from "@/lib/schema";
import {
  type WebhookService,
  feedUrls,
  MAX_BOARDS,
  newBoardId,
  integrationSchema,
} from "@/lib/schema";
import { DEFAULT_DENSITY, packByRef, packDesign, packKey, packLightAccents, packScene, type ThemePack } from "@/lib/theme";
import { iconsEqual, type IconStyle } from "@/lib/icon-style";
import { typographyEqual, type Typography } from "@/lib/typography";
import { OWN_TYPE_KEYS, editedOwnType, lightPackType, packType, recordOwnType, siteOwnType, siteOwnTypeFrom, type OwnType } from "@/lib/theme-schedule";
import { newThemeId } from "@/lib/prefs";
import { instanceLabels } from "@/lib/widgets/labels";
import { useConfirm } from "../Confirm";
import { useAutosave, type SaveOptions, type SaveState } from "../useAutosave";
import { settingsPatch } from "../settingsPatch";
import { deleteBoardAndCards, saveBoards, saveIntegrations, saveSettingsPatch } from "../settingsApi";
import { alsoTheirCards, onlyOn } from "../boards/boardView";
import { diffList } from "@/lib/list-patch";
import { withoutWidgets } from "@/lib/layout";
import { remapWidgetGroups } from "@/lib/groups";
import type { GroupMerges } from "../useGroups";
import type { ServiceId } from "@/lib/services/ids";
import { reorder } from "../useReorder";
import { useKeyedRows } from "./useKeyedRows";

// The settings form's state: the draft settings object, the autosave that
// persists it, and the per-section updaters every section component edits
// it through. One hook so the sections share a single draft and autosave.

type Row = Board["layout"]["sections"][number];

export function useSettingsDraft(
  initialSettings: Settings,
  initialWidgets: WidgetInstance[],
  initialBoards: Board[],
  initialIntegrations: Integration[],
  themePacks: ThemePack[],
  // The group merges made since this draft was seeded (#398).
  groupMerges: GroupMerges = { seq: 0, map: {} }
) {
  const [settings, setSettings] = useState<Settings>(initialSettings);
  // The widget instances (#297), as stored. Nothing here saves them: a
  // widget's editor on Boards & widgets stores it itself, one widget at a
  // time, exactly as the panel beside a board does (#588), and hands the
  // result to adoptWidgets. The list was saved from this draft until then,
  // which raced the panel. A feed card's blank URL rows are trimmed up front
  // (the resolved list, like the home page uses), so a half-typed row saved
  // earlier doesn't linger; one with none left keeps a row to type into, as
  // it had when added: its box was gone on reopening (#951).
  const [widgets, setWidgets] = useState<WidgetInstance[]>(() =>
    initialWidgets.map((w) => (w.type === "feed" ? { ...w, urls: feedUrls(w).length > 0 ? feedUrls(w) : [""] } : w))
  );
  // Persistence is automatic: every change debounce-saves via useAutosave —
  // only the keys that changed since the last successful save (settingsPatch),
  // so this tab can't revert what another surface saved meanwhile. `saved`
  // starts as the initial state; useAutosave serializes saves, and a failed
  // save leaves it unchanged so its keys go out again with the next one.
  const saved = useRef<Settings>(settings);
  const save = useCallback(async (next: Settings, opts?: SaveOptions) => {
    const patch = settingsPatch(saved.current, next);
    if (Object.keys(patch).length === 0) return;
    await saveSettingsPatch(patch as SettingsInput, { keepalive: opts?.keepalive });
    saved.current = next;
  }, []);
  const settingsSave = useAutosave(settings, save);
  // A group merge, on any admin page, moved the widgets' filters on
  // the server (#398): move them here too, so a widget's editor shows the
  // surviving group and its next save doesn't send the old id back.
  const appliedMerge = useRef(groupMerges.seq);
  useEffect(() => {
    if (groupMerges.seq === appliedMerge.current) return;
    appliedMerge.current = groupMerges.seq;
    setWidgets((ws) => remapWidgetGroups(ws, groupMerges.map));
  }, [groupMerges]);
  // The boards (#298), with their own autosave to /api/boards. A board's rows
  // go out only when this form changed them since the last save, so it can't
  // overwrite an arrangement the on-page editor saved meanwhile. Each list
  // goes out as what changed since its last successful save (#396), never as
  // the whole page-load copy; a failed save leaves the snapshot, so the
  // change goes out again with the next one.
  const [boards, setBoards] = useState<Board[]>(initialBoards);
  const savedBoards = useRef<Board[]>(initialBoards);
  // Which boards exist on the server yet: a new board's page 404s until its
  // first save lands, so its Arrange link waits for this.
  const [savedBoardIds, setSavedBoardIds] = useState<ReadonlySet<string>>(
    () => new Set(initialBoards.map((b) => b.id))
  );
  const boardsSave = useAutosave(boards, async (next, opts) => {
    // Each board as the API takes it, its layout only when this form changed
    // it; the diff then keeps the boards this form didn't touch out of the
    // save (#396).
    const item = (b: Board, withLayout: boolean) => ({
      id: b.id,
      name: b.name,
      visibility: b.visibility,
      // Sent ("" for none) so clearing one here sticks; the audience (#423)
      // likewise, null for none.
      icon: b.icon ?? "",
      theme: b.theme ?? "",
      kiosk: b.kiosk ?? "layout",
      audience: b.audience ?? null,
      ...(withLayout ? { layout: { sections: b.layout.sections } } : {}),
    });
    const before = new Map(savedBoards.current.map((b) => [b.id, b]));
    const patch = diffList(
      savedBoards.current.map((b) => item(b, false)),
      next.map((b) => item(b, JSON.stringify(before.get(b.id)?.layout) !== JSON.stringify(b.layout)))
    );
    if (!patch) return;
    await saveBoards(patch, { keepalive: opts?.keepalive });
    savedBoards.current = next;
    setSavedBoardIds(new Set(next.map((b) => b.id)));
  });
  const [integrations, setIntegrations] = useState<Integration[]>(initialIntegrations);
  const savedIntegrations = useRef<Integration[]>(initialIntegrations);
  const integrationsSave = useAutosave(integrations, async (next, opts) => {
    const patch = diffList(savedIntegrations.current, next);
    if (!patch) return;
    await saveIntegrations(patch, { keepalive: opts?.keepalive });
    savedIntegrations.current = next;
  });
  // One status for the header: saving while any is, else the latest error.
  const saves = [settingsSave, boardsSave, integrationsSave];
  const status: SaveState = saves.some((x) => x.status === "saving")
    ? "saving"
    : saves.some((x) => x.status === "error")
      ? "error"
      : saves.some((x) => x.status === "saved")
        ? "saved"
        : "idle";
  const error = saves.map((x) => x.error).find((e) => e) ?? null;
  // The manual option (#589): send whatever is waiting out its pause at
  // once, and try again what failed.
  const saveNow = () => saves.forEach((x) => x.saveNow());
  const canSaveNow = saves.some((x) => x.canSaveNow);
  // Store a change to the settings at once, from an in-place editor (#589):
  // an alert channel, an announcement. The editor waits on it and shows its
  // own state. What was stored is then taken into the draft and the copy the
  // autosave is diffed against alike, so nothing is sent twice, and into a
  // save that's waiting, so it isn't undone (#1336). `change` is applied to
  // whatever each holds by then, so it must only touch its own item.
  const storeSettings = async (change: (s: Settings) => Settings, opts?: SaveOptions) => {
    const patch = settingsPatch(saved.current, change(saved.current));
    if (Object.keys(patch).length > 0) await saveSettingsPatch(patch as SettingsInput, { keepalive: opts?.keepalive });
    saved.current = change(saved.current);
    settingsSave.rebase(change);
    setSettings(change);
  };
  const confirm = useConfirm();

  const theme = settings.theme;
  // The themes the site names, for its type: the default, and light mode's
  // own where it has one.
  const named = (t: Settings["theme"]) =>
    [t.preset ? packByRef(themePacks, t.preset) : undefined, t.presetLight ? packByRef(themePacks, t.presetLight) : undefined] as const;
  // An edit on Site look. One to a font or a type setting changes that one
  // setting in both: what the site wears and its own (`ownType`, #1289),
  // which is what a theme without the setting is worn in, and what comes
  // back when the theme that brought the rest stops being the default.
  // Without that, Text size set to Standard under a theme with a number
  // font made the whole of its type settings the site's, for good.
  const updateTheme = (patch: Partial<Settings["theme"]>) =>
    setSettings((s) => {
      const next = { ...s.theme, ...patch };
      if (!OWN_TYPE_KEYS.some((k) => k in patch)) return { ...s, theme: next };
      const [dark, light] = named(s.theme);
      const own = editedOwnType(siteOwnTypeFrom(s.theme, dark, light), s.theme, next);
      return { ...s, theme: recordOwnType(next, own, dark, light) };
    });

  const alerts = settings.alerts;
  const updateAlerts = (patch: Partial<Settings["alerts"]>) =>
    setSettings((s) => ({ ...s, alerts: { ...s.alerts, ...patch } }));
  // The channels themselves (#291) are stored from the Alerts page, each from
  // its own editor (#589, storeSettings).

  // The integrations (#300): a list of instances with their own autosave.
  const updateIntegration = (id: string, patch: Partial<Integration>) =>
    setIntegrations((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  // A new integration's id is its type's while that's free (so the pre-3.0
  // environment variable applies to it, as to a migrated one), else the type
  // and a short random suffix.
  const addIntegration = (type: ServiceId) =>
    setIntegrations((list) => [
      ...list,
      integrationSchema.parse({
        id: list.some((i) => i.id === type) ? `${type}-${newThemeId().slice(0, 6)}` : type,
        type,
      }),
    ]);
  // Take in a change the Integrations page already stored itself (its editor
  // saves one integration at a time, #586): the list here, the copy the next
  // save is diffed against and a save that's waiting move together, so it
  // isn't sent again, nor undone (#1336).
  // The Media page's feeds (#840) lose a removed integration here as the
  // server's do (keepMediaFeeds), in the draft and in the copy it's diffed
  // against alike, so a later save of the page's settings can't send its
  // id back for a new integration that's taken it.
  const keepFeeds = (list: Integration[]) => {
    const there = new Set(list.map((i) => i.id));
    const prune = (s: Settings): Settings =>
      s.media.integrations.every((id) => there.has(id)) ? s : { ...s, media: { ...s.media, integrations: s.media.integrations.filter((id) => there.has(id)) } };
    saved.current = prune(saved.current);
    settingsSave.rebase(prune);
    setSettings(prune);
  };
  const adoptIntegrations = (change: (list: Integration[]) => Integration[]) => {
    savedIntegrations.current = change(savedIntegrations.current);
    integrationsSave.rebase(change);
    setIntegrations(change);
    keepFeeds(savedIntegrations.current);
  };
  const removeIntegration = async (id: string, label: string) => {
    const ok = await confirm({
      title: `Remove ${label}?`,
      // Its own inbound webhook goes too (#801).
      message: integrations.find((i) => i.id === id)?.webhook?.enabled
        ? "Its connection settings go with it, and so does its inbound webhook: the address pasted into it stops working. The service itself isn't touched."
        : "Its connection settings go with it. The service itself isn't touched.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    setIntegrations((list) => list.filter((i) => i.id !== id));
    keepFeeds(integrations.filter((i) => i.id !== id));
  };

  // Inbound webhooks (#204). Turning one on mints a token if it has none (an
  // integration's own, #801, or a type's from before, WebhooksManager);
  // "Regenerate" rotates it (invalidating the old URL). A random 32-hex token —
  // crypto.randomUUID is available in every browser this admin runs in.
  const webhooks = settings.webhooks;
  const updateWebhooks = (patch: Partial<Settings["webhooks"]>) =>
    setSettings((s) => ({ ...s, webhooks: { ...s.webhooks, ...patch } }));
  const updateWebhookService = (
    service: WebhookService,
    patch: Partial<Settings["webhooks"][WebhookService]>
  ) =>
    setSettings((s) => ({
      ...s,
      webhooks: {
        ...s.webhooks,
        [service]: { ...s.webhooks[service], ...patch },
      },
    }));
  const genWebhookToken = () => crypto.randomUUID().replace(/-/g, "");

  // Take in a change to the widgets that is already stored (#588): one
  // saved from its editor, one added, one removed.
  const adoptWidgets = (change: (list: WidgetInstance[]) => WidgetInstance[]) => setWidgets(change);
  // Likewise for the boards, when the server changed their rows itself
  // (removing a widget takes it off every board), or made one (#827).
  const adoptBoards = (change: (list: Board[]) => Board[]) => {
    savedBoards.current = change(savedBoards.current);
    boardsSave.rebase(change);
    setSavedBoardIds(new Set(savedBoards.current.map((b) => b.id)));
    setBoards(change);
  };
  // Change one board's placed widgets: their order, width, and whether each
  // shows. Saved with the boards.
  const updateBoardRows = (boardId: string, update: (rows: Row[]) => Row[]) =>
    setBoards((bs) =>
      bs.map((b) => (b.id === boardId ? { ...b, layout: { ...b.layout, sections: update(b.layout.sections) } } : b))
    );

  // Board management (#298): add, rename, reorder, set visibility, delete.
  // Deleting a board takes only its arrangement; the widget instances it
  // placed stay (they're shared, and may sit on other boards).
  const addBoard = (name: string) => {
    if (boards.length >= MAX_BOARDS) return;
    setBoards((bs) => [
      ...bs,
      {
        id: newBoardId(name, bs.map((b) => b.id)),
        name: name.trim(),
        visibility: "public",
        layout: { sections: [] },
      },
    ]);
  };
  // An icon of "" clears it (#316).
  const updateBoard = (
    id: string,
    patch: { name?: string; visibility?: BoardVisibility; icon?: string; theme?: string; kiosk?: KioskView; audience?: Audience | null }
  ) =>
    setBoards((bs) =>
      bs.map((b) => {
        if (b.id !== id) return b;
        const { audience, ...rest } = patch;
        const next = { ...b, ...rest, ...(audience === undefined ? {} : audience ? { audience } : {}) };
        if (audience === null) delete next.audience;
        if (!next.icon) delete next.icon;
        if (!next.theme) delete next.theme;
        if (next.kiosk !== "ambient") delete next.kiosk;
        return next;
      })
    );
  const moveBoard = (from: number, to: number) => setBoards((bs) => reorder(bs, from, to));
  // Answers with the cards deleted with it.
  const removeBoard = async (id: string, label: string): Promise<string[]> => {
    if (boards.length <= 1) return [];
    // Its own cards can go with it (#827): a template's few, left on no
    // board, would still count toward how many a site can have.
    const board = boards.find((b) => b.id === id);
    const known = new Set(widgets.map((w) => w.id));
    const own = board ? onlyOn(board, boards).filter((w) => known.has(w)) : [];
    let cardsToo = false;
    const ok = await confirm({
      title: `Delete the ${label} board?`,
      message: "Its arrangement goes with it. The widgets on it stay, ready to place on another board.",
      confirmLabel: "Delete board",
      danger: true,
      ...(own.length > 0 ? { also: { label: alsoTheirCards(own.length), set: (on: boolean) => (cardsToo = on) } } : {}),
    });
    if (!ok) return [];
    if (cardsToo) {
      const gone = new Set(await deleteBoardAndCards(id));
      setWidgets((ws) => ws.filter((w) => !gone.has(w.id)));
      adoptBoards((list) =>
        list.filter((b) => b.id !== id).map((b) => ({ ...b, layout: withoutWidgets(b.layout, gone) }))
      );
      return [...gone];
    }
    setBoards((bs) => bs.filter((b) => b.id !== id));
    return [];
  };

  // What the admin calls each widget instance (#297).
  const widgetLabels = instanceLabels(widgets);
  const alertTypeLabel: Record<AlertType, string> = {
    generic: "Generic JSON webhook",
    discord: "Discord",
    slack: "Slack",
    ntfy: "ntfy",
  };
  const alertUrlPlaceholder: Record<AlertType, string> = {
    generic: "https://example.com/hook",
    discord: "https://discord.com/api/webhooks/…",
    slack: "https://hooks.slack.com/services/…",
    ntfy: "https://ntfy.sh/your-topic",
  };

  // The site banner and the status page's announcements are stored from the
  // Announcements page, each from its own editor (#589, storeSettings).
  const announcement = settings.announcement;
  const statusAnnouncements = settings.statusAnnouncements;

  // The list editor below threads a FUNCTIONAL updater through setSettings
  // (update off the latest sub-array, never a render-captured snapshot), so a
  // batched pair of row mutations can't drop data — see useKeyedRows.
  const bangs = settings.search.bangs;
  const setBangs = (
    update: (prev: Settings["search"]["bangs"]) => Settings["search"]["bangs"]
  ) =>
    setSettings((s) => ({ ...s, search: { ...s.search, bangs: update(s.search.bangs) } }));
  const bangRows = useKeyedRows(bangs, setBangs);
  const updateBang = (i: number, patch: Partial<Settings["search"]["bangs"][number]>) =>
    setBangs((list) => list.map((b, idx) => (idx === i ? { ...b, ...patch } : b)));

  // Apply a theme pack as the site default: record it as the preset and copy its
  // concrete design/scene/colors into the theme fields the layout actually reads.
  // This seeds BOTH modes from the one pack (dark parts + the pack's own light
  // surfaces and light accent, #725) and clears any separate light-mode
  // override, so light follows dark unless the admin diverges it below.
  // Packs are picked and recorded by their gallery key (#446), so renaming
  // one keeps it selected.
  function applyDefaultTheme(ref: string) {
    const pack = packByRef(themePacks, ref);
    if (!pack) return;
    setSettings((s) => {
      // Over the site's own fonts and type settings, not the ones the theme
      // before this brought (#823, #1289): those leave with it. The site's
      // own are kept beside what it wears while the two differ (`ownType`),
      // so this holds after a reload, after the theme is deleted, and for
      // a look that names no theme.
      const own = siteOwnType(s.theme, themePacks);
      const next: Settings["theme"] = {
        ...s.theme,
        preset: packKey(pack),
        design: pack.design,
        scene: pack.scene,
        accentFrom: pack.dark.accentFrom,
        accentTo: pack.dark.accentTo,
        ...packLightAccents(pack),
        background: pack.dark.background,
        foreground: pack.dark.foreground,
        presetLight: undefined,
        // A pack's own light design/scene (#334), else light follows dark.
        designLight: pack.designLight,
        sceneLight: pack.sceneLight,
        backgroundLight: pack.light.background,
        foregroundLight: pack.light.foreground,
        tune: pack.tune,
        tuneLight: undefined,
        sceneIntensity: undefined,
        sceneMotion: undefined,
        sceneIntensityLight: undefined,
        sceneMotionLight: undefined,
        // A pack's fonts when it carries them (#330); else the site's own,
        // the heading font as well as the body font (#471). Light mode's are
        // the pack's own where it has them (#1265); where it has dark ones
        // alone light follows those, and under a pack with none the site's
        // own light ones stand, though a separate light theme's go with it.
        // Its type settings the same (#824). One rule with the theme
        // schedule's (packType in lib/theme-schedule.ts).
        // And its density (#1297), else the site's own.
        ...packType(own, pack),
        status: pack.status,
        statusLight: pack.statusLight,
        wallpaper: pack.wallpaper,
        wallpaperLight: pack.wallpaperLight,
      };
      return { ...s, theme: recordOwnType(next, own, pack, undefined) };
    });
  }

  // The default theme was edited in the gallery (#587): the site's copy of
  // it follows, field by field, wherever it still holds what the theme had.
  // A field since set differently on Site look (a light-mode look of its
  // own, another font) is left as it is. Takes the theme before and after
  // the edit, so it doesn't depend on which gallery this render saw.
  // Light mode's fields are left alone while light mode is another theme's
  // (presetLight): they're that theme's, and where neither theme has one
  // (status colours, a wallpaper, light fonts, type settings) the site's
  // empty field equals this theme's old empty one, and an edit to this
  // theme's light look would write over the other's (#824).
  const LIGHT_FIELDS = new Set([
    "designLight",
    "sceneLight",
    "backgroundLight",
    "foregroundLight",
    "statusLight",
    "wallpaperLight",
    "fontLight",
    "headingFontLight",
    "typographyLight",
    "densityLight",
  ]);
  function followDefaultTheme(prev: ThemePack, next: ThemePack) {
    const fromPack = (pack: ThemePack, own: OwnType): Record<string, unknown> => ({
      design: pack.design,
      scene: pack.scene,
      accentFrom: pack.dark.accentFrom,
      accentTo: pack.dark.accentTo,
      background: pack.dark.background,
      foreground: pack.dark.foreground,
      designLight: pack.designLight,
      sceneLight: pack.sceneLight,
      backgroundLight: pack.light.background,
      foregroundLight: pack.light.foreground,
      tune: pack.tune,
      status: pack.status,
      statusLight: pack.statusLight,
      wallpaper: pack.wallpaper,
      wallpaperLight: pack.wallpaperLight,
      // Its fonts and type settings over the site's own (#1289): what the
      // theme gave the site before the edit, and what it gives it now. So
      // one it stops carrying goes back to the site's own, and its first
      // font takes effect, which a field-by-field copy of the theme's own
      // missed: the site held its own font there, not the theme's none.
      ...packType(own, pack),
    });
    const same = (k: string, a: unknown, b: unknown) =>
      k === "typography" || k === "typographyLight"
        ? (k === "typography" || (a === undefined) === (b === undefined)) && typographyEqual(a as Typography | undefined, b as Typography | undefined)
        : k === "icons"
          ? iconsEqual(a as IconStyle | undefined, b as IconStyle | undefined)
          : JSON.stringify(a) === JSON.stringify(b);
    setSettings((s) => {
      if (s.theme.preset !== packKey(prev) && s.theme.preset !== prev.name) return s;
      const light = named(s.theme)[1];
      // The site's own, against the theme as it was: the gallery this
      // render saw may hold either version.
      const own = siteOwnTypeFrom(s.theme, prev, light);
      const was = fromPack(prev, own);
      const now = fromPack(next, own);
      const held = s.theme as Record<string, unknown>;
      const patch: Record<string, unknown> = {};
      for (const k of Object.keys(now)) {
        if (s.theme.presetLight && LIGHT_FIELDS.has(k)) continue;
        if (!same(k, held[k], was[k]) || same(k, now[k], was[k])) continue;
        patch[k] = now[k];
      }
      // Light mode another theme's, and one of its fonts or its type
      // settings left out because it had what dark wore: it's named now,
      // or it would follow dark's new one.
      if (s.theme.presetLight) {
        const t = s.theme;
        if ("font" in patch && t.fontLight === undefined) patch.fontLight = t.font;
        if (("headingFont" in patch || "font" in patch) && t.headingFontLight === undefined) patch.headingFontLight = t.headingFont ?? t.fontLight ?? t.font;
        if ("typography" in patch && t.typographyLight === undefined) patch.typographyLight = t.typography ?? {};
        if ("density" in patch && t.densityLight === undefined) patch.densityLight = t.density ?? DEFAULT_DENSITY;
      }
      // Recorded even where the site looks the same: given the very density
      // or font the site has as its own, the theme would be taken to have
      // brought it (#1297).
      const theme = recordOwnType({ ...s.theme, ...patch }, own, next, light);
      return Object.keys(patch).length === 0 && JSON.stringify(theme.ownType) === JSON.stringify(s.theme.ownType) ? s : { ...s, theme };
    });
  }

  // A theme is leaving the gallery. Where the site names it, as its default
  // or for light mode, the site keeps the look it took from it, and what's
  // its own of the fonts and type settings is recorded while the theme can
  // still say (#1289): afterwards there's nothing to compare with, and the
  // theme's fonts would count as the site's own for good. Stored at once,
  // and waited for, so the theme is deleted only after it: a record beside
  // a theme that's still there does no harm, and a theme gone without one
  // can't be put right.
  function forgetTheme(gone: ThemePack) {
    return storeSettings((s) => {
      const is = (ref: string | undefined) => !!ref && !!packByRef([gone], ref);
      if (!is(s.theme.preset) && !is(s.theme.presetLight)) return s;
      const [dark, light] = named(s.theme);
      const own = siteOwnTypeFrom(s.theme, is(s.theme.preset) ? gone : dark, is(s.theme.presetLight) ? gone : light);
      const next = recordOwnType(s.theme, own, is(s.theme.preset) ? undefined : dark, is(s.theme.presetLight) ? undefined : light);
      return JSON.stringify(next.ownType) === JSON.stringify(s.theme.ownType) ? s : { ...s, theme: next };
    });
  }

  // Give light mode a wholly independent look (design + scene + surfaces) from a
  // different pack. An empty name means "same as dark" — clear the override and
  // re-seed the light surfaces from the dark default's pack.
  function applyLightDefault(ref: string) {
    setSettings((s) => {
      const t = s.theme;
      const darkPack = named(t)[0];
      const own = siteOwnType(t, themePacks);
      if (!ref) {
        // A light pack's fonts and type settings go with it, or light keeps
        // them rather than following dark (#471): back to what the default
        // theme gives light mode over the site's own (#1265, #824, #1289),
        // its own light ones or the site's. Under a look that names no
        // theme, light follows the look's dark ones where those aren't the
        // site's own, and has the site's own light ones where they are.
        const light: Pick<OwnType, "fontLight" | "headingFontLight" | "typographyLight" | "densityLight"> = darkPack ? packType(own, darkPack) : t.ownType ? {} : own;
        const next: Settings["theme"] = {
          ...t,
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
        return { ...s, theme: recordOwnType(next, own, darkPack, undefined) };
      }
      const pack = packByRef(themePacks, ref);
      if (!pack) return s;
      const next: Settings["theme"] = {
        ...t,
        presetLight: packKey(pack),
        designLight: packDesign(pack, false),
        sceneLight: packScene(pack, false),
        // The light theme's own accent (#725), not the dark one's.
        accentFromLight: pack.light.accentFrom,
        accentToLight: pack.light.accentTo,
        backgroundLight: pack.light.background,
        foregroundLight: pack.light.foreground,
        tuneLight: pack.tune,
        sceneIntensityLight: undefined,
        sceneMotionLight: undefined,
        // Its light look's fonts and type settings, and the site's own
        // where it has none (#1289): not the default theme's, which light
        // took by following dark.
        ...lightPackType(own, pack, t),
        statusLight: pack.statusLight ?? pack.status,
        wallpaperLight: pack.wallpaperLight ?? pack.wallpaper,
      };
      return { ...s, theme: recordOwnType(next, own, darkPack, pack) };
    });
  }


  return {
    settings,
    setSettings,
    status,
    error,
    saveNow,
    canSaveNow,
    storeSettings,
    confirm,
    theme,
    updateTheme,
    alerts,
    updateAlerts,
    adoptWidgets,
    adoptBoards,
    updateBoardRows,
    integrations,
    updateIntegration,
    addIntegration,
    adoptIntegrations,
    removeIntegration,
    webhooks,
    updateWebhooks,
    updateWebhookService,
    genWebhookToken,
    boards,
    savedBoardIds,
    addBoard,
    updateBoard,
    moveBoard,
    removeBoard,
    widgets,
    widgetLabels,
    alertTypeLabel,
    alertUrlPlaceholder,
    announcement,
    statusAnnouncements,
    bangs,
    setBangs,
    bangRows,
    updateBang,
    applyDefaultTheme,
    followDefaultTheme,
    forgetTheme,
    applyLightDefault,
  };
}

export type SettingsDraft = ReturnType<typeof useSettingsDraft>;
