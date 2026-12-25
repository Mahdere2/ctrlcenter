"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { MAX_AREA_TITLE, type Area } from "@/lib/areas";
import { MaxLengthNote, MoveButtons } from "./admin/ui";
import { MoreMenu, toggleBtn, toolBtn } from "./LayoutEditor";
import { AREA_TITLE, areaGridClass } from "./BoardSection";
import { CardsInSection } from "./SectionTitle";
import { bringIntoSight } from "./inSight";

// How long it says why an emptied title is back.
const EMPTIED_MS = 8_000;

// A section in the layout editor (#829): its cards, always open, under a
// header in the title's place, where it's named, moved, hidden and taken
// apart. Dragged by the header, it moves as one. What else a section is, is
// the board's on every screen, so a phone's view (#828) only moves it and
// hides it.
export function AreaFrame({
  area,
  index,
  count,
  cards,
  cellClass,
  onPhone,
  naming,
  onNamed,
  onTitle,
  onMove,
  onCollapsed,
  onHide,
  onUngroup,
  onWide,
  onGrab,
  landed,
  placeholder,
  leaving,
  over,
  children,
}: {
  area: Area;
  // Its place among what the board has beside it.
  index: number;
  count: number;
  // How many cards it shows.
  cards: number;
  cellClass: string;
  onPhone: boolean;
  // Just made: its title is ready to be typed over.
  naming: boolean;
  onNamed: () => void;
  onTitle: (title: string) => void;
  onMove: (from: number, to: number) => void;
  onCollapsed: (on: boolean) => void;
  onHide: () => void;
  onUngroup: () => void;
  // To the wide screen's view, where the rest of what it is can be changed.
  onWide: () => void;
  onGrab: (e: React.PointerEvent<HTMLElement>, frame: HTMLElement | null) => void;
  // It just came to where it is: outlined for a moment.
  landed: boolean;
  // It's being dragged: its slot. Or a card is, and would land in it.
  placeholder: boolean;
  // It's held over the tray beside the cards, and has no slot.
  leaving: boolean;
  over: boolean;
  children: ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const [draft, setDraft] = useState(area.title);
  // Named somewhere else: an Undo.
  const [title, setTitle] = useState(area.title);
  if (title !== area.title) {
    setTitle(area.title);
    setDraft(area.title);
  }
  // Its bar, not the whole of it, which may be taller than the screen.
  const showBar = (smooth = false) => {
    const bar = frame.current?.querySelector<HTMLElement>("[data-area-header]");
    if (bar) bringIntoSight(bar, smooth);
  };
  // Its title was emptied, and is back: said for a moment, or until it's
  // typed in again (#1325).
  const [emptied, setEmptied] = useState(false);
  useEffect(() => {
    if (!emptied) return;
    const timer = window.setTimeout(() => setEmptied(false), EMPTIED_MS);
    return () => window.clearTimeout(timer);
  }, [emptied]);
  const keep = () => {
    const next = draft.trim();
    // A section always has a title: it's what opens it.
    if (next === "") setEmptied(true);
    if (next === "" || next === area.title) setDraft(area.title);
    else onTitle(next);
  };
  useEffect(() => {
    if (!naming) return;
    onNamed();
    const input = titleRef.current;
    if (!input) return;
    showBar(true);
    input.focus({ preventScroll: true });
    input.select();
  }, [naming, onNamed]);
  // Moving it puts its cell in the page again, which drops the focus from what
  // moved it: a button, which the last step turns off, or the frame's own
  // arrow keys. The page goes along with it, so the button stays under the
  // pointer for the next press (as a card's does, #1211).
  const barTop = () => frame.current?.querySelector("[data-area-header]")?.getBoundingClientRect().top ?? 0;
  const pressed = useRef<{ label: string | null; top: number } | null>(null);
  const step = (label: string | null, from: number, to: number) => {
    pressed.current = { label, top: barTop() };
    onMove(from, to);
  };
  useLayoutEffect(() => {
    const press = pressed.current;
    if (press === null) return;
    pressed.current = null;
    const buttons = [...(frame.current?.querySelectorAll<HTMLButtonElement>("[data-area-move] button") ?? [])];
    const button = buttons.find((b) => b.getAttribute("aria-label") === press.label && !b.disabled) ?? buttons.find((b) => !b.disabled);
    (press.label === null ? frame.current : button)?.focus({ preventScroll: true });
    window.scrollBy({ top: barTop() - press.top, behavior: "instant" });
    showBar();
  });
  const more = (
    <>
      <button type="button" aria-pressed={!!area.collapsed} onClick={() => onCollapsed(!area.collapsed)} title="Someone opening the board sees its title, and presses it for the cards" className={toggleBtn}>
        {area.collapsed && <span aria-hidden>✓ </span>}
        Starts closed
      </button>
      <button type="button" onClick={onUngroup} title={`Take ${area.title} apart: its cards stay, in their order`} className={toolBtn}>
        Ungroup
      </button>
    </>
  );
  return (
    <div
      ref={frame}
      data-area-id={area.id}
      data-open="true"
      role="group"
      aria-label={`${area.title}, section`}
      // For the keyboard to go to as it's shown again, or named.
      tabIndex={-1}
      aria-describedby={`${id}-keys`}
      onKeyDown={(e) => {
        const dir = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
        if (e.target !== e.currentTarget || dir === 0 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        if (index + dir >= 0 && index + dir < count) step(null, index, index + dir);
      }}
      suppressHydrationWarning
      className={`relative rounded-2xl outline-offset-[11px] transition-[outline-color] focus-visible:outline-2 focus-visible:outline-violet-400 ${
        placeholder ? "bg-violet-400/10 outline-2 outline-dashed outline-violet-400" : over || landed ? "outline-2 outline-solid outline-violet-400" : "outline-1 outline-solid outline-fg/20"
      } ${cellClass} ${leaving ? "hidden" : ""}`}
    >
      <span id={`${id}-keys`} hidden>
        The up and down arrow keys move it.
      </span>
      {/* Held, no taller than a few cards: a tall one's whole height filled a
          phone's screen, with nothing in sight to put it by (#1325). */}
      <div className={placeholder ? "invisible max-h-64 overflow-hidden" : ""}>
        <div
          data-area-header
          data-editor-keep
          onPointerDown={(e) => onGrab(e, frame.current)}
          onContextMenu={(e) => {
            if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
          }}
          className="mb-4 flex min-h-11 scroll-mt-24 cursor-grab max-sm:mb-6 flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-ink-60 select-none [-webkit-touch-callout:none]"
        >
          <span aria-hidden className="shrink-0 text-base text-ink-55">
            ⠿
          </span>
          {onPhone ? (
            // On a line of its own once it's too long to share the buttons'.
            <span className={`max-w-[calc(100%-1.75rem)] flex-[1_0_auto] ${AREA_TITLE}`}>{area.title}</span>
          ) : (
            <>
              <label htmlFor={id} className="sr-only">
                Section title
              </label>
              <input
                ref={titleRef}
                id={id}
                value={draft}
                maxLength={MAX_AREA_TITLE}
                aria-describedby={`${id}-note`}
                // As wide as what's in it, on a bar the rest of which drags.
                size={Math.max(20, draft.length + 2)}
                onChange={(e) => {
                  setEmptied(false);
                  setDraft(e.target.value);
                }}
                onBlur={keep}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    keep();
                    frame.current?.focus({ preventScroll: true });
                  }
                  // Only what was typed goes (useLayoutEditor's Escape).
                  if (e.key === "Escape") setDraft(area.title);
                }}
                data-typed={draft !== area.title || undefined}
                className={`min-h-11 flex-[1_1_10rem] cursor-text rounded-lg border border-transparent bg-transparent px-2 outline-none hover:border-fg/20 focus-visible:border-violet-400 sm:max-w-full sm:flex-none ${AREA_TITLE}`}
              />
              {/* While it's typed, not for as long as the section has it. */}
              <MaxLengthNote id={`${id}-note`} value={draft === area.title ? "" : draft} max={MAX_AREA_TITLE} />
            </>
          )}
          <div data-frame-chrome className="ml-auto flex cursor-default flex-wrap items-center gap-1.5">
            <span data-area-move>
              <MoveButtons
                index={index}
                count={count}
                label={area.title}
                onMove={(from, to) => step(`Move ${area.title} ${to < from ? "up" : "down"}`, from, to)}
              />
            </span>
            {onPhone ? (
              <MoreMenu>
                <p className="text-xs text-ink-70">Its title, whether it starts closed, and Ungroup are under Wide screen: a section is the same on every screen.</p>
                <button type="button" onClick={onWide} className={toolBtn}>
                  Open it under Wide screen
                </button>
              </MoreMenu>
            ) : (
              <>
                <div className="hidden items-center gap-1.5 sm:flex">{more}</div>
                <div className="sm:hidden">
                  <MoreMenu>{more}</MoreMenu>
                </div>
              </>
            )}
            <button
              type="button"
              onClick={onHide}
              title={onPhone ? `Leave ${area.title} out on phones and most upright tablets; a wide screen still has it` : `Hide ${area.title} and its cards from the page (they move to the tray below)`}
              className={toolBtn}
            >
              {onPhone ? "Hide on phones" : "Hide"}
            </button>
          </div>
          {emptied && (
            <p role="alert" className="basis-full text-sm text-ink-80">
              A section needs a title to open it by, so it’s still {area.title}.
            </p>
          )}
        </div>
        <div data-area-grid suppressHydrationWarning className={areaGridClass(onPhone)}>
          <CardsInSection>{children}</CardsInSection>
        </div>
        {cards === 0 && <p className="rounded-xl border border-dashed border-fg/20 px-4 py-6 text-center text-sm text-ink-60">With no cards left, {area.title} goes when you let go</p>}
      </div>
    </div>
  );
}
