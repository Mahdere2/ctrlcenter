"use client";

// Moving cards in the layout editor by dragging them (#312): one pointer-event
// gesture for mouse, pen and touch, replacing HTML5 drag-and-drop.
// - Grab a card anywhere. A mouse drag starts after a few pixels, so a click
//   still selects; on touch a long press starts it, so a swipe still scrolls.
// - While dragging, the page shows the result: the grid renders in the order
//   a drop would leave, with an invisible copy of the card holding its slot
//   (Dashboard), and the card itself floats under the pointer.
// - The page scrolls when the pointer nears the top or bottom edge.
// - Escape cancels and puts everything back.
// - Cards drag between the grid and the tray: onto the tray hides a card,
//   and a hidden widget dragged from the tray into the grid lands where it's
//   dropped.
// - A section (#829) is dragged as one, by its header, among what the board
//   has beside it; a card goes into the section it's held over, and out of
//   the one it was in.
// Nothing changes until the drop, which is one change and so one undo step.
import { useCallback, useEffect, useRef, useState } from "react";
import { TABLET_QUERY } from "./useIsLarge";

export type Rect = { left: number; top: number; right: number; bottom: number };
type Point = { x: number; y: number };

export type DropCard = { rect: Rect; fullRow: boolean };

const inside = (r: Rect, p: Point) => p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
const distance = (r: Rect, p: Point) =>
  Math.hypot(Math.max(r.left - p.x, 0, p.x - r.right), Math.max(r.top - p.y, 0, p.y - r.bottom));

// Where the dragged card would land: its index among the other cards (which
// keep their relative order), given where they are on screen now.
// - Over the card's own placeholder, nothing changes: once the preview has
//   moved the slot under the pointer, holding still stays put.
// - Otherwise the nearest card decides: before it or after it, by which half
//   of it the pointer is on — across for cards side by side, down for stacked
//   or full-row ones. A band around its middle keeps the current answer, so
//   the target doesn't flicker between two slots.
export function dropIndex({
  pointer,
  cards,
  placeholder,
  current,
  sideBySide,
}: {
  pointer: Point;
  cards: DropCard[];
  placeholder: Rect | null;
  current: number;
  sideBySide: boolean;
}): number {
  if (cards.length === 0) return 0;
  if (placeholder && inside(placeholder, pointer)) return current;
  let nearest = 0;
  let best = Infinity;
  cards.forEach((c, i) => {
    const d = distance(c.rect, pointer);
    if (d < best) {
      best = d;
      nearest = i;
    }
  });
  const { rect, fullRow } = cards[nearest];
  const across = sideBySide && !fullRow;
  const ratio = across
    ? (pointer.x - rect.left) / Math.max(1, rect.right - rect.left)
    : (pointer.y - rect.top) / Math.max(1, rect.bottom - rect.top);
  const target = ratio >= 0.5 ? nearest + 1 : nearest;
  // The dead band only holds an answer that's already beside this card.
  if (ratio > 0.4 && ratio < 0.6 && (current === nearest || current === nearest + 1)) return current;
  return target;
}

export type CardDrag = {
  id: string;
  // A whole section (#829), by its id, or a card.
  kind: "card" | "area";
  // The section the card was in, and the one it would land in.
  home: string | null;
  area: string | null;
  // Its visible index when it came from the grid; null from the tray. A
  // section's is its first card's.
  from: number | null;
  // Where it would land among the other visible cards (for a section, those of
  // no part of it); null while a tray widget isn't over the grid yet.
  to: number | null;
  overTray: boolean;
  // The pointer, the grab point within the card, and the card's size.
  x: number;
  y: number;
  grabX: number;
  grabY: number;
  width: number;
  height: number;
};

const MOUSE_SLOP = 6;
const TOUCH_SLOP = 8;
const LONG_PRESS_MS = 250;
const RETARGET_MS = 100;
const SETTLE_MS = 500;
const SCROLL_ZONE_TOP = 72;
// Above the editor bar.
const SCROLL_ZONE_BOTTOM = 110;
const SCROLL_MAX = 18;

// How far around a section's cards still is in it, coming and going: further
// out than in, so a card held at its edge stays where it is.
const AREA_IN = 4;
const AREA_OUT = 20;

const toRect = (r: DOMRect): Rect => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });

export function usePointerReorder({
  enabled,
  gridRef,
  trayRef,
  cellAttr = "data-widget-id",
  areaAttr,
  keepArea = false,
  onMove,
  onMoveArea = () => {},
  onHide = () => {},
  onPlace = () => {},
  dragging,
  oneColumn = false,
}: {
  // Edit mode is on.
  enabled: boolean;
  gridRef: React.RefObject<HTMLElement | null>;
  // Where a card goes to be hidden; a grid without one only reorders (the
  // Integrations page's cards, #671).
  trayRef?: React.RefObject<HTMLElement | null>;
  // The attribute that marks the grid's cards, holding each one's id.
  cellAttr?: string;
  // The attribute that marks its sections (#829), if it has any: each holds a
  // [data-area-grid] with its cards.
  areaAttr?: string;
  // A card stays in the section it's in, or in none.
  keepArea?: boolean;
  // Set while a card is being dragged, from activation to the drop or
  // cancel, so the editor's Escape stands down (useLayoutEditor, #400).
  dragging?: React.RefObject<boolean>;
  // The cards are one under another whatever the screen (the layout editor's
  // picture of a phone, #828).
  oneColumn?: boolean;
  // A grid card dropped somewhere else in the grid, in this section or none.
  onMove: (id: string, from: number, to: number, area: string | null) => void;
  // A section dropped somewhere else: its first card's index was `from`, and
  // it goes before the `to`th of the cards that aren't its own.
  onMoveArea?: (id: string, from: number, to: number) => void;
  // A grid card dropped on the tray.
  onHide?: (id: string, kind: CardDrag["kind"]) => void;
  // A tray widget dropped in the grid, at this visible index.
  onPlace?: (id: string, to: number, area: string | null) => void;
}) {
  const [drag, setDrag] = useState<CardDrag | null>(null);
  const dragRef = useRef<CardDrag | null>(null);
  // Set when a drag ends, so the click that follows the pointerup doesn't
  // select or toggle anything.
  const suppressClick = useRef(false);
  const cleanupRef = useRef<(() => void) | null>(null);
  // The page's height goes back to its own a moment after a drag, or at once
  // when the editor closes in that moment.
  const settling = useRef(0);
  const beside = useRef<HTMLElement | null>(null);
  const callbacks = useRef({ onMove, onMoveArea, onHide, onPlace });
  useEffect(() => {
    callbacks.current = { onMove, onMoveArea, onHide, onPlace };
  });
  const settle = useCallback(() => {
    if (!settling.current) return;
    window.clearTimeout(settling.current);
    settling.current = 0;
    document.body.style.removeProperty("min-height");
    beside.current?.style.removeProperty("min-height");
  }, []);
  useEffect(
    () => () => {
      cleanupRef.current?.();
      settle();
    },
    [settle]
  );
  // While a touch drag is live, keep the browser from scrolling under it.
  // The listener has to be in place before the touch starts — the browser
  // decides then whether it may scroll without asking — so it stays on for
  // all of edit mode and only acts during a drag.
  const touchDragging = useRef(false);
  useEffect(() => {
    if (!enabled) return;
    const block = (e: TouchEvent) => {
      if (touchDragging.current) e.preventDefault();
    };
    document.addEventListener("touchmove", block, { passive: false });
    return () => document.removeEventListener("touchmove", block);
  }, [enabled]);

  const update = useCallback((next: CardDrag | null) => {
    dragRef.current = next;
    setDrag(next);
  }, []);

  // Where the drag would land now, from the cards on screen.
  const retarget = useCallback((d: CardDrag): CardDrag => {
    const pointer = { x: d.x, y: d.y };
    const tray = trayRef?.current?.getBoundingClientRect();
    const overTray = !!tray && inside(toRect(tray), pointer);
    const grid = gridRef.current;
    if (!grid) return { ...d, overTray };
    const gridRect = grid.getBoundingClientRect();
    // A tray widget joins the grid once the pointer comes near it, from
    // below or, where the tray's beside it (#828), from the side.
    const near = pointer.y <= gridRect.bottom + 48 && pointer.x >= gridRect.left - 48 && pointer.x <= gridRect.right + 48;
    if (d.from === null && d.to === null && (overTray || !near)) {
      return { ...d, overTray };
    }
    // Over its own slot nothing changes: once the preview has moved the slot
    // under the pointer, holding still stays put.
    const slot = grid.querySelector(`[${d.kind === "area" ? areaAttr : cellAttr}="${CSS.escape(d.id)}"]`);
    if (slot && d.to !== null && inside(toRect(slot.getBoundingClientRect()), pointer)) return { ...d, overTray };
    const cardsIn = (frame: HTMLElement) => frame.querySelector<HTMLElement>("[data-area-grid]");
    let frames = areaAttr ? Array.from(grid.querySelectorAll<HTMLElement>(`:scope > [${areaAttr}]`)) : [];
    // A card from the tray that keeps its section, all of which was there: the
    // section is only this card's slot, and goes where the card does.
    const itsOwn = keepArea && d.kind === "card" && d.from === null ? frames.find((f) => slot !== null && f.contains(slot) && f.querySelectorAll(`[${cellAttr}]`).length === 1) : undefined;
    if (itsOwn) {
      if (d.to !== null && inside(toRect(itsOwn.getBoundingClientRect()), pointer)) return { ...d, overTray };
      frames = frames.filter((f) => f !== itsOwn);
    }
    // The section it's held over, if it can go in one.
    const over =
      d.kind === "area"
        ? undefined
        : keepArea
          ? frames.find((f) => f.getAttribute(areaAttr!) === d.home)
          : frames.find((f) => {
              // One whose only card is the one held is all of it.
              const cards = cardsIn(f)?.getBoundingClientRect();
              const r = cards && cards.height > 0 ? cards : f.getBoundingClientRect();
              const by = f.getAttribute(areaAttr!) === d.area ? AREA_OUT : AREA_IN;
              return inside({ left: r.left - by, top: r.top - by, right: r.right + by, bottom: r.bottom + by }, pointer);
            });
    const area = over?.getAttribute(areaAttr!) ?? null;
    // What's side by side with it there, and every card on the page, both
    // without what's dragged.
    const box = (over && cardsIn(over)) ?? grid;
    const width = box.getBoundingClientRect().width;
    const beside = (Array.from(box.children) as HTMLElement[]).filter((c) => c !== slot && (c.hasAttribute(cellAttr) || frames.includes(c)));
    const all = Array.from(grid.querySelectorAll<HTMLElement>(`[${cellAttr}]`)).filter((c) => c !== slot && !slot?.contains(c));
    // Where the first card at or after one of those is, among all of them.
    const placeOf = (i: number): number => {
      for (const el of beside.slice(i)) {
        const at = all.findIndex((c) => el.contains(c));
        if (at >= 0) return at;
      }
      const last = beside.findLast((el) => all.some((c) => el.contains(c)));
      if (last) return all.findLastIndex((c) => last.contains(c)) + 1;
      // A section with none but the one dragged: where it was.
      return Math.min(d.from ?? all.length, all.length);
    };
    const to = placeOf(
      dropIndex({
        pointer,
        cards: beside.map((c) => {
          const r = c.getBoundingClientRect();
          return { rect: toRect(r), fullRow: r.width >= width - 1 };
        }),
        placeholder: null,
        // Its place now, if that's among these.
        current: area === d.area && d.to !== null ? [...beside.keys(), beside.length].findIndex((i) => placeOf(i) === d.to) : -1,
        // A section is as wide as the board: it goes over a card or under it,
        // never beside it.
        sideBySide: !oneColumn && d.kind !== "area" && window.matchMedia(TABLET_QUERY).matches,
      })
    );
    return overTray && d.from === null ? { ...d, overTray } : { ...d, overTray, to, area };
  }, [gridRef, trayRef, cellAttr, areaAttr, keepArea, oneColumn]);

  // Start tracking a press on a card (from = its visible index) or a tray
  // chip (from = null). Becomes a drag past the slop, or after a long press
  // on touch. `card`: what is dragged, when the press is on a handle of it
  // rather than on the card itself. `home`: the section a card is in. `kind`:
  // a section, when that's what is dragged.
  const begin = useCallback(
    (e: React.PointerEvent<HTMLElement>, id: string, from: number | null, card?: HTMLElement | null, { kind = "card", home = null }: { kind?: CardDrag["kind"]; home?: string | null } = {}) => {
      if (e.button !== 0 || dragRef.current) return;
      if ((e.target as Element).closest("[data-frame-chrome], button, a, input, select, textarea")) return;
      const touch = e.pointerType === "touch";
      const el = card ?? e.currentTarget;
      const start = { x: e.clientX, y: e.clientY };
      const pointerId = e.pointerId;
      let active = false;
      let last = start;
      let lastRetarget = 0;
      // It's moved since, too soon after to be looked at then.
      let stale = false;
      let frame = 0;
      let timer = 0;

      const activate = () => {
        active = true;
        if (dragging) dragging.current = true;
        const r = el.getBoundingClientRect();
        const d: CardDrag = {
          id,
          kind,
          home,
          area: home,
          from,
          to: from,
          overTray: false,
          x: last.x,
          y: last.y,
          grabX: start.x - r.left,
          grabY: start.y - r.top,
          width: r.width,
          height: r.height,
        };
        update(from === null ? retarget(d) : d);
        document.body.style.setProperty("cursor", "grabbing");
        // The press began a text selection, which the drag would carry over
        // every card it passes, and leave behind (#880).
        document.body.style.setProperty("user-select", "none");
        document.body.style.setProperty("-webkit-user-select", "none");
        window.getSelection()?.removeAllRanges();
        // The slot leaves the page above and comes in below as a card is held
        // at an edge. The browser keeps what's in sight where it was as that
        // happens, which took the page back by as much as it had scrolled
        // (#1320).
        document.documentElement.style.setProperty("overflow-anchor", "none");
        // Nor does it move as what's held takes less room than it had, a tall
        // section most of all (#1325): the page stays as long as what's in
        // sight needs, or it would scroll back from under the pointer.
        window.clearTimeout(settling.current);
        settling.current = 0;
        document.body.style.setProperty("min-height", `${Math.ceil(window.scrollY + window.innerHeight)}px`);
        // Nor does the tray beside a phone's view, which goes no further down
        // than that does: with the card held over it out of there, it slid
        // off from under the pointer, and the card came back.
        beside.current = el.closest<HTMLElement>("[data-drag-room]");
        beside.current?.style.setProperty("min-height", `${beside.current.offsetHeight}px`);
        if (touch) {
          touchDragging.current = true;
          navigator.vibrate?.(10);
        }
        frame = requestAnimationFrame(scroll);
      };

      // Scroll near the top and bottom edges, faster the closer it gets.
      const scroll = () => {
        const y = last.y;
        const bottom = window.innerHeight - SCROLL_ZONE_BOTTOM;
        const dy =
          y < SCROLL_ZONE_TOP
            ? -SCROLL_MAX * ((SCROLL_ZONE_TOP - y) / SCROLL_ZONE_TOP)
            : y > bottom
              ? SCROLL_MAX * Math.min(1, (y - bottom) / SCROLL_ZONE_BOTTOM)
              : 0;
        if (dy !== 0) {
          window.scrollBy(0, dy);
          const d = dragRef.current;
          if (d) update(retarget(d));
        } else if (stale && performance.now() - lastRetarget >= RETARGET_MS) {
          // Held still after a quick move: the slot goes where it would land.
          stale = false;
          lastRetarget = performance.now();
          const d = dragRef.current;
          if (d) update(retarget(d));
        }
        frame = requestAnimationFrame(scroll);
      };

      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        last = { x: ev.clientX, y: ev.clientY };
        if (!active) {
          const moved = Math.hypot(last.x - start.x, last.y - start.y);
          if (touch) {
            // Moving before the long press fires is a scroll, not a drag.
            if (moved > TOUCH_SLOP) end();
          } else if (moved > MOUSE_SLOP) {
            activate();
          }
          return;
        }
        const d = dragRef.current;
        if (!d) return;
        const now = performance.now();
        const moved = { ...d, x: last.x, y: last.y };
        if (now - lastRetarget < RETARGET_MS) {
          stale = true;
          update(moved);
          return;
        }
        stale = false;
        lastRetarget = now;
        update(retarget(moved));
      };

      const up = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        // Where it is now, not where the last (throttled) retarget left it.
        const d = dragRef.current && retarget({ ...dragRef.current, x: ev.clientX, y: ev.clientY });
        end();
        if (!active || !d) return;
        suppressClick.current = true;
        // A click may not follow (the card moved out from under it).
        window.setTimeout(() => (suppressClick.current = false), 0);
        const { onMove, onMoveArea, onHide, onPlace } = callbacks.current;
        if (d.overTray) {
          if (d.from !== null) onHide(d.id, d.kind);
        } else if (d.from === null) {
          if (d.to !== null) onPlace(d.id, d.to, d.area);
        } else if (d.to !== null && (d.to !== d.from || d.area !== d.home)) {
          if (d.kind === "area") onMoveArea(d.id, d.from, d.to);
          else onMove(d.id, d.from, d.to, d.area);
        }
      };

      const key = (ev: KeyboardEvent) => {
        if (ev.key !== "Escape" || !active) return;
        ev.preventDefault();
        // Immediate: the editor's Escape listens on window too, and
        // stopPropagation can't keep a later listener on the same target
        // from running (#400).
        ev.stopImmediatePropagation();
        end();
      };

      // No text selection starts while a press is tracked: a mouse press
      // begins one before the drag is on, and some browsers rebuild it from
      // its anchor as the pointer moves even once it's cleared (#880).
      const noSelect = (ev: Event) => ev.preventDefault();

      const end = () => {
        document.removeEventListener("selectstart", noSelect, true);
        window.clearTimeout(timer);
        cancelAnimationFrame(frame);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", end);
        window.removeEventListener("keydown", key, true);
        touchDragging.current = false;
        if (dragging) dragging.current = false;
        document.body.style.removeProperty("cursor");
        document.body.style.removeProperty("user-select");
        document.body.style.removeProperty("-webkit-user-select");
        document.documentElement.style.removeProperty("overflow-anchor");
        // Once the cards are back at their own heights, and packed.
        if (active) settling.current = window.setTimeout(settle, SETTLE_MS);
        cleanupRef.current = null;
        update(null);
      };

      cleanupRef.current?.();
      cleanupRef.current = end;
      if (!touch) document.addEventListener("selectstart", noSelect, true);
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", end);
      // Capture phase, like the editor's Escape (which would leave edit
      // mode): that one stands down while `dragging` is set, and should it
      // run second instead, the handler above has already stopped the event.
      window.addEventListener("keydown", key, true);
      if (touch) timer = window.setTimeout(activate, LONG_PRESS_MS);
    },
    [retarget, settle, update, dragging]
  );

  // For the card's click handler: whether this click ends a drag (and so
  // should be ignored).
  const clickEndsDrag = useCallback(() => {
    const was = suppressClick.current;
    suppressClick.current = false;
    return was;
  }, []);

  return { drag, begin, clickEndsDrag };
}
