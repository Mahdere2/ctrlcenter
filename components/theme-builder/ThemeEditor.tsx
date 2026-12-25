"use client";

import { useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { ChipGroup } from "../ChipGroup";
import { RenameField } from "../InlineRename";
import { buttonClasses } from "@/lib/buttons";
import { colorSetsEqual, type ThemePack } from "@/lib/theme";
import { THEME_NAME_MAX, themeName, themeNameCut, type CustomTheme, type Promote } from "@/lib/prefs";
import type { Mode } from "../prefs/themeApply";
import { TABS } from "./constants";
import type { ThemeDraft } from "./useThemeDraft";
import ColorsTab from "./ColorsTab";
import DesignTab from "./DesignTab";
import TuneTab from "./TuneTab";
import SceneTab from "./SceneTab";
import FontTab from "./FontTab";
import IconsTab from "./IconsTab";
import { PreviewCard } from "./PreviewCard";
import { useLookPrefs } from "../PrefsProvider";
import { useClearOfFocus } from "../useClearOfFocus";

// A theme's editor, under its tile's row (#639): which theme, whether the
// look still is it, Dark and Light, the parts of the theme as tabs that wrap
// rather than clip on a phone, and what saving does. A site theme is kept
// as it is: the changes become a theme of your own. One of yours saves over
// itself.

const EDIT_TABS = TABS.filter((t) => t.id !== "themes");
type EditTab = (typeof EDIT_TABS)[number]["id"];

const GLYPH = (mode: Mode) =>
  mode === "dark" ? (
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
  ) : (
    <>
      <circle cx="12" cy="12" r="5" />
      <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
    </>
  );

// Which look is on screen and being changed: dark or light, previewed live
// without changing the mode you chose. Its name is on screen (#730): beside
// a mode's own Light and Dark, an unnamed one read as the same control.
// Which look, dark or light. Until the look has hydrated neither is
// pressed (#745): the mode on screen isn't known to React yet, and Light
// showed pressed on a dark device until the page had loaded.
export function ModeSwitch({ d, label, hint }: { d: ThemeDraft; label: string; hint: string }) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      <span aria-hidden className="text-xs text-ink-60">
        {label}
      </span>
      <ChipGroup
      label={`${label}: ${hint}`}
      capitalize
      options={(["dark", "light"] as const).map((m): { value: Mode | ""; label: ReactNode } => ({
        value: m,
        label: (
          <>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {GLYPH(m)}
            </svg>
            {m}
          </>
        ),
      }))}
      value={d.hydrated ? d.editMode : ""}
      onChange={(m) => {
        if (m) d.setPreviewMode(m);
      }}
      />
    </div>
  );
}

// What to call a look that no theme holds: yours, or the site's while you
// haven't chosen one.
export const lookName = (d: ThemeDraft, mode: ThemeDraft["editMode"]) => (d.chosenFor(mode) ? "your own look" : "the site's look");

// A name longer than is kept, said rather than cut in silence.
const tooLong = (typed: string) =>
  themeNameCut(typed) ? `A name is kept up to ${THEME_NAME_MAX} characters, so the end of this one is cut.` : null;

const SaveFailed = () => (
  <p role="status" className="w-full text-xs text-status-down">
    Couldn&apos;t save it: your browser is blocking storage (private mode, or full).
  </p>
);

export default function ThemeEditor({
  id,
  d,
  pack,
  theme,
  promote,
  onClose,
  onSaved,
}: {
  id: string;
  d: ThemeDraft;
  pack?: ThemePack;
  theme?: CustomTheme;
  promote?: Promote;
  onClose: () => void;
  // The look saved as one of yours: that theme.
  onSaved: (theme: CustomTheme) => void;
}) {
  // Neither: the look on screen, colors of your own that no theme holds
  // (#760), to be saved as a theme, or the site's look before you change it.
  const own = !pack && !theme;
  const { textSize: ownTextSize } = useLookPrefs();
  const [tab, setTab] = useState<EditTab>("colors");
  const [saveName, setSaveName] = useState(() => (pack ? themeName(`My ${pack.name}`) : own ? "My look" : ""));
  const [renaming, setRenaming] = useState(false);
  // What a rename came to, where it isn't what was typed: said until the
  // look's own line has something new to say.
  const [renamed, setRenamed] = useState<{ text: string; over: string } | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const name = theme?.name ?? pack?.name ?? lookName(d, d.editMode);
  // Whether the look on screen is still the theme as it is.
  const same = theme ? d.savedActive(theme) : pack ? d.packActive(pack, d.editMode) : true;
  // Over a look that's no theme, a palette is the only change there is to
  // undo (#937). It's named where it's not the theme's own colors.
  const changed = own ? d.canUndoPalette(d.editMode) : !same;
  const mine = theme ?? pack;
  const palette = changed && !(mine && colorSetsEqual(d.colorsFor(d.editMode), mine[d.editMode])) ? d.paletteOn(d.editMode) : null;
  const how = palette ? `In ${palette.name} colors` : "Changed";
  // How the look on screen stands with the theme.
  const standing = own
    ? d.chosenFor(d.editMode)
      ? palette
        ? `${how}, not saved as a theme yet`
        : "Not saved as a theme yet"
      : "As the site has it"
    : same
      ? theme
        ? "As you saved it"
        : "As the site has it"
      : theme
        ? `${how}, not saved yet`
        : how;
  if (renamed && renamed.over !== standing) setRenamed(null);
  const nameField = useRef<HTMLTextAreaElement>(null);
  const pressed = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  // The part last used, which is just before the strip for someone at the
  // keyboard.
  const lastAt = useRef<HTMLElement | null>(null);
  // What's kept of the name, where that isn't what's typed: said as it is,
  // not once it's saved.
  const kept = themeName(saveName);
  const nameNote = kept ? tooLong(saveName) : "Give it a name to save it.";
  const nameNoteId = useId();
  const bar = useRef<HTMLDivElement>(null);
  useClearOfFocus(bar, changed);

  // The strip goes once there's nothing changed, and focus with it: to the
  // tab it was in. Pressed from the keyboard (a click of no count), back to
  // the part it came from, in sight: the tab was above the screen.
  function leaveStrip(e: MouseEvent) {
    const part = e.detail === 0 && lastAt.current?.isConnected ? lastAt.current : null;
    if (part) part.focus();
    else document.getElementById(`tb-tab-${tab}`)?.focus({ preventScroll: true });
  }

  function revert(e: MouseEvent) {
    leaveStrip(e);
    // A palette goes on dark and light at once, and comes off both, leaving
    // each as it was before it. More than that changed, the theme goes back
    // on.
    if (!mine || d.onlyPalette(mine, d.editMode)) d.takeOffPalette(d.editMode);
    else if (theme) d.applyNamedTheme(theme.id);
    else if (pack) {
      d.takeOffPalette(d.editMode, true);
      d.applyPack(pack, d.editMode);
    }
  }

  async function saveAsMine() {
    const n = kept;
    if (!n) return;
    // A name you already use updates that theme, once confirmed, rather
    // than adding a second under the same name.
    const existing = d.customThemes.find((t) => t.name.toLowerCase() === n.toLowerCase());
    if (
      existing &&
      !(await d.confirm({
        title: `Update “${existing.name}”?`,
        message: "One of your themes already has this name. It will be replaced with the look on screen now, both modes.",
        confirmLabel: "Update",
      }))
    )
      return;
    const saved = d.saveNamedTheme(n, existing?.id);
    setSaveFailed(!saved);
    if (saved) onSaved(saved);
  }

  function saveOver(e: MouseEvent) {
    if (!theme) return;
    const ok = d.saveNamedTheme(theme.name, theme.id);
    setSaveFailed(!ok);
    if (ok) leaveStrip(e);
  }

  async function remove() {
    if (!theme) return;
    const ok = await d.confirm({
      title: `Delete “${theme.name}”?`,
      message: "It can't be recovered. The look on screen stays as it is.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    d.deleteNamedTheme(theme.id);
    d.say(`Deleted “${theme.name}”.`);
    onClose();
  }

  function onTabKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: EDIT_TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = EDIT_TABS[(to + EDIT_TABS.length) % EDIT_TABS.length].id;
    setTab(next);
    document.getElementById(`tb-tab-${next}`)?.focus();
  }

  return (
    <section
      id={id}
      aria-label={`Editing ${name}`}
      // As the admin's editors do (#1197). Not a dialog's own, opened from in
      // here but drawn elsewhere, nor one already answered, nor the one that
      // takes back what's being composed or clears a search.
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented || e.nativeEvent.isComposing || !(e.target instanceof Node) || !e.currentTarget.contains(e.target)) return;
        if (e.target instanceof HTMLInputElement && e.target.type === "search" && e.target.value) return;
        e.preventDefault();
        onClose();
      }}
      className="@container flex flex-col gap-4 rounded-2xl border border-[color-mix(in_srgb,var(--accent-from)_35%,transparent)] bg-[color-mix(in_srgb,var(--accent-from)_6%,transparent)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-[1_1_14rem] space-y-1">
          {renaming && theme ? (
            <RenameField
              initialValue={theme.name}
              label={`Rename ${theme.name}`}
              onCommit={(v) => {
                const blank = !themeName(v);
                if (!blank) setSaveFailed(!d.renameNamedTheme(theme.id, v));
                const note = blank ? `A name can't be blank, so it's still “${theme.name}”.` : tooLong(v);
                setRenamed(note ? { text: note, over: standing } : null);
                setRenaming(false);
              }}
              onCancel={() => setRenaming(false)}
              // To the name, where it was: Rename is a screen or more below,
              // and what came of it is said here.
              back={() => heading.current}
              wraps
              className="accent-focus w-full rounded-md border border-fg/15 bg-fg/5 px-2 py-1 text-base font-bold text-fg outline-none"
            />
          ) : (
            <h3 ref={heading} tabIndex={-1} className="accent-focus rounded text-base font-bold [overflow-wrap:anywhere] outline-none">Editing {name}</h3>
          )}
          <p className="text-xs [overflow-wrap:anywhere] text-ink-60" role="status">
            {renamed?.text ?? standing}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ModeSwitch d={d} label="Editing" hint="which look, dark or light" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close the editor"
            className={`${buttonClasses("ghost", "icon")} shrink-0`}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Wraps onto a second line on a narrow phone, so no part is out of
          sight (#125). */}
      <div role="tablist" aria-label="Parts of the theme" className="flex flex-wrap gap-1">
        {EDIT_TABS.map((t, i) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tb-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`tb-panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => onTabKey(e, i)}
            className={`min-h-9 rounded-full border px-3.5 text-xs font-medium transition-colors pointer-coarse:min-h-11 ${
              tab === t.id ? "border-fg/25 bg-fg/10 text-fg" : "border-fg/10 text-ink-60 hover:bg-fg/5 hover:text-ink-90"
            }`}
          >
            {t.name}
          </button>
        ))}
      </div>

      <div className="grid gap-5 @[44rem]:grid-cols-[minmax(0,1fr)_15rem] @[44rem]:items-start">
        <div className="min-w-0" onFocus={(e) => (lastAt.current = e.target)}>
          {tab === "colors" && <ColorsTab d={d} />}
          {tab === "design" && <DesignTab d={d} />}
          {tab === "tune" && <TuneTab d={d} />}
          {tab === "scene" && <SceneTab d={d} canUpload={!!promote} />}
          {tab === "font" && <FontTab d={d} canUpload={!!promote} />}
          {tab === "icons" && <IconsTab d={d} />}
        </div>
        {/* The look as it stands, beside the controls where there's room;
            on a phone the page itself is the preview. */}
        <div className="hidden @[44rem]:sticky @[44rem]:top-4 @[44rem]:block">
          {/* At the theme's text size where the reader has their own
              (#824), which the page is drawn at. */}
          <PreviewCard mode={d.editMode} textSize={ownTextSize ? (d.typographyFor(d.editMode)?.textSize ?? "standard") : undefined} />
        </div>
      </div>

      {/* What's changed is on your pages at once, so it's said here, with the
          way back and the way to keep it (#937): in sight wherever the tab
          is scrolled to, where Undo was a screen above a palette on a phone
          and Save two below it. */}
      {changed && (
        <div
          ref={bar}
          data-changed-bar
          className="glass-card-solid sticky bottom-[var(--stuck-line,0px)] z-[5] -mx-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-fg/10 px-4 py-2.5 max-md:bottom-[calc(3.625rem+max(0.375rem,env(safe-area-inset-bottom))+var(--stuck-line,0px))] sm:-mx-5 sm:px-5"
        >
          <p className="min-w-0 flex-1 basis-40 text-xs text-ink-70">
            {how}, on your pages now. {theme ? "Not saved in the theme." : "Not saved as a theme."}
          </p>
          <button type="button" onClick={revert} className={buttonClasses("ghost", "sm")}>
            Undo the changes
          </button>
          {theme ? (
            <button type="button" onClick={saveOver} className={buttonClasses("primary", "sm")}>
              Save
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                nameField.current?.scrollIntoView?.({ block: "center" });
                nameField.current?.focus({ preventScroll: true });
              }}
              className={buttonClasses("primary", "sm")}
            >
              Name and save
            </button>
          )}
          {theme && saveFailed && <SaveFailed />}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-fg/10 pt-4">
        {pack || own ? (
          <>
            <p className="w-full text-xs text-ink-60">
              {pack
                ? "A site theme is kept as it is: your changes become a theme of your own, both modes."
                : "Save it to keep it: a theme of your own, both modes, to put back on whenever you like."}
            </p>
            {/* On as many lines as the name takes, as Rename is. */}
            <textarea
              ref={nameField}
              rows={1}
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              // Tabbed into, its text is selected to type over, as in a field
              // of one line; a press puts the caret where it is.
              onPointerDown={() => (pressed.current = true)}
              onFocus={(e) => {
                if (!pressed.current) e.currentTarget.select();
                pressed.current = false;
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                void saveAsMine();
              }}
              aria-label="Name for your theme"
              aria-describedby={nameNote ? nameNoteId : undefined}
              className="accent-focus field-sizing-content min-w-0 flex-1 resize-none basis-48 rounded-lg border border-fg/10 bg-fg/5 px-3 py-2 text-fg outline-none transition-colors"
            />
            <button type="button" onClick={() => void saveAsMine()} disabled={!kept} className={buttonClasses("primary", "sm")}>
              Save as my theme
            </button>
            {nameNote && (
              <p id={nameNoteId} className="w-full text-xs text-ink-60">
                {nameNote}
              </p>
            )}
          </>
        ) : theme ? (
          <>
            <button type="button" onClick={() => void d.copyCode(theme)} className={buttonClasses("ghost", "sm")}>
              Copy as code
            </button>
            <button
              type="button"
              onClick={() => {
                setRenamed(null);
                setRenaming(true);
              }}
              className={buttonClasses("ghost", "sm")}
            >
              Rename
            </button>
            {/* Not disabled while they're at it: that takes focus off them. */}
            {promote && (
              <>
                <button type="button" onClick={() => void d.addToGallery(theme, changed)} aria-disabled={d.addingToGallery} className={`${buttonClasses("ghost", "sm")} aria-disabled:opacity-60`}>
                  Add to site themes
                </button>
                <button type="button" onClick={() => void d.promoteTheme(theme, changed)} aria-disabled={d.promoting} className={`${buttonClasses("ghost", "sm")} aria-disabled:opacity-60`}>
                  Set as site theme
                </button>
              </>
            )}
            <span className="flex-1" />
            <button type="button" onClick={() => void remove()} className={buttonClasses("danger", "sm")}>
              Delete
            </button>
          </>
        ) : null}
        {saveFailed && !(theme && changed) && <SaveFailed />}
      </div>
    </section>
  );
}
