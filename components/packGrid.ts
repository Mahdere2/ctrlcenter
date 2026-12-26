import { serializeForScript } from "@/lib/serialize";
import { applyFolds } from "./areaFolds";
import { LARGE_QUERY, TABLET_QUERY } from "./useIsLarge";

// One pass of the dashboard grid's vertical layout (useGridLayout): each
// cell's row-span and margins from its measured height, its own space and
// the grid's gap. Self-contained, with nothing imported and nothing from
// around it, since the board also runs it as an inline script, as text, the
// moment its cells are in the page (#957): the first paint then puts the
// cards where they settle, rather than in source order until the page's
// script has loaded.
//
// Two modes, by viewport:
//  • pack (md+): masonry. Rows become a fine track (4px) with no row-gap,
//    and each cell gets a row-span from its measured height plus the grid gap
//    and its own top/bottom space, so cards pack up the columns yet keep an
//    even, tunable gap. Each is given its place (`seat`), left to right, then
//    down.
//  • linear (below md): a plain single-column grid — row-gap provides the
//    spacing and a cell's space is applied as margins.
//
// `tablet`: from md to lg, where the board has two columns (tabletPlaces,
// lib/layout.ts), and a card marked `data-fill` takes both when they're
// level by then and it would leave half of the row empty.
//
// A section's cards (#829) are a grid of their own inside its cell, which is
// laid out first: the cell is as tall as that comes to.
export function packGrid(grid: HTMLElement, gap: number, pack: boolean, tablet = false): void {
  const ROW_UNIT = 4; // px per implicit row track in pack mode
  const COLUMNS = tablet ? 2 : 24;
  // How much further down a card starts (px) to keep its place in the order,
  // and to be level with the ones beside it.
  const KEEP = 48;
  const PLACED = ["margin-top", "margin-right", "margin-bottom", "margin-left", "grid-row-start", "grid-row-end", "grid-column-start", "grid-column-end", "position"];
  const sides = ["top", "right", "bottom", "left"] as const;
  const spaceOf = (cell: HTMLElement) => {
    const out = { top: 0, right: 0, bottom: 0, left: 0 };
    // No for…of here or below: a build for older browsers would make it a
    // helper the inline script doesn't have.
    sides.forEach((side) => {
      out[side] = Number(cell.dataset[`space${side[0].toUpperCase()}${side.slice(1)}`]) || 0;
    });
    return out;
  };
  // A cell with nothing to show (Favorites with none pinned, on a larger
  // screen) takes no room: in the flow it would still take a gap, and in
  // pack mode start its column a gap lower than the others (#852). Out of
  // the flow it's still observed, so it comes back once it has content.
  // Nor does one that's left out here (a phone's own order hides it, #828),
  // whatever space it has around it elsewhere.
  const empty = (cell: HTMLElement, height: number) => {
    if (height > 0) return false;
    const s = spaceOf(cell);
    if ((s.top || s.right || s.bottom || s.left) && getComputedStyle(cell).display !== "none") return false;
    cell.style.position = "absolute";
    return true;
  };
  type Seat = { cell: HTMLElement; order: number; span: number; rows: number; row: number; col: number };
  // Where each card goes, in the order they're in: along the row while
  // there's room, else down to the next, as the browser's own placement has
  // it, but for two things. That one took whichever column was free first,
  // so a card a few pixels taller than the one beside it had the two below
  // swap sides, and the Tab key met the right-hand one first (#1187): here
  // the next in the order goes first unless it would wait more than KEEP.
  // And cards of a row that would start within KEEP of each other start
  // together, rather than a little lower one by one (#1173): a tile with a
  // line more than the one beside it left every row under it out of step.
  const seat = (seats: Seat[], refit: (at: Seat) => void) => {
    // The first free track in each column.
    const ends: number[] = [];
    for (let c = 0; c < COLUMNS; c++) ends.push(0);
    const free = (c: number, span: number) => Math.max.apply(null, ends.slice(c, c + span));
    const fill = (s: Seat) => {
      for (let c = s.col; c < s.col + s.span; c++) ends[c] = s.row + s.rows;
    };
    let line: Seat[] = [];
    let next = 0; // the column after the last card's
    let row = 0; // the furthest down one has started
    // Along the row it's in, while that starts about level with it; else
    // the first column from the left that's free soon enough, which may be
    // under a card that's still beside others (`fresh`). Never more than KEEP
    // above the furthest down so far, as a card after another isn't over it.
    const place = (s: Seat): { col: number; row: number; fresh: boolean } => {
      const cost: number[] = [];
      for (let c = 0; c + s.span <= COLUMNS; c++) cost.push(Math.max(free(c, s.span), row));
      const soon = Math.min.apply(null, cost) + KEEP / ROW_UNIT;
      const level = line.length > 0 ? Math.min(soon, line[0].row + KEEP / ROW_UNIT) : -1;
      const along = cost.findIndex((n, c) => c >= next && n <= level);
      const col = along >= 0 ? along : cost.findIndex((n) => n <= soon);
      const top = free(col, s.span);
      return { col, row: top < (along >= 0 ? line[0].row : row) - KEEP / ROW_UNIT ? row : top, fresh: along < 0 };
    };
    seats.forEach((s) => {
      let at = place(s);
      if (tablet && s.cell.hasAttribute("data-fill")) {
        const under = Math.abs(at.row + s.rows - ends[1 - at.col]);
        const level = Math.abs(ends[0] - ends[1]);
        if (level * ROW_UNIT <= KEEP && level < under) {
          s.span = COLUMNS;
          s.cell.style.gridColumnStart = "1";
          s.cell.style.gridColumnEnd = `span ${COLUMNS}`;
          refit(s);
          at = place(s);
        }
      }
      s.col = at.col;
      s.row = at.row;
      if (at.fresh) line = [];
      const level = line.filter((m) => Math.abs(m.row - s.row) * ROW_UNIT <= KEEP);
      s.row = Math.max.apply(null, [s.row].concat(level.map((m) => m.row)));
      level.forEach((m) => {
        m.row = s.row;
        fill(m);
      });
      fill(s);
      line.push(s);
      row = Math.max(row, s.row);
      next = s.col + s.span;
    });
    seats.forEach((s) => {
      s.cell.style.gridColumnStart = `${s.col + 1}`;
      s.cell.style.gridRowStart = `${s.row + 1}`;
      s.cell.style.gridRowEnd = `span ${s.rows}`;
    });
  };
  const lay = (grid: HTMLElement) => {
    const list = Array.from(grid.children) as HTMLElement[];
    // Hold the grid at its current height for the duration of the pass.
    // Clearing the spans below collapses the grid to a handful of pixels
    // until the new spans are written, and the measurement in between
    // forces a layout in that state: the document shrinks, the browser
    // clamps the scroll position to fit, and a visitor editing a card
    // below the fold finds the page scrolled to the top (#341).
    // The whole of it before a section's own is touched, for the same reason.
    grid.style.minHeight = `${grid.getBoundingClientRect().height}px`;
    // One that's folded waits until it's opened.
    Array.from(grid.querySelectorAll<HTMLElement>("[data-area-grid]")).forEach((inner) => {
      if (!inner.closest('[data-open="false"]')) lay(inner);
    });
    grid.style.removeProperty("margin-bottom");
    // Reset per-cell props first so a mode/space change never leaves a stale
    // margin or span behind (and heights measure unconstrained).
    list.forEach((cell) => PLACED.forEach((prop) => cell.style.removeProperty(prop)));
    if (pack) {
      grid.style.gridAutoRows = `${ROW_UNIT}px`;
      grid.style.rowGap = "0px";
      // The space at a card's sides first, as it makes the card narrower and
      // so taller. Then read them all, then write: reflow at most twice, and
      // once more for a card that takes a tablet's whole row.
      list.forEach((cell) => {
        const s = spaceOf(cell);
        if (s.left) cell.style.marginLeft = `${s.left}px`;
        if (s.right) cell.style.marginRight = `${s.right}px`;
      });
      const heights = list.map((c) => c.getBoundingClientRect().height);
      const spans = list.map((c) => {
        const set = getComputedStyle(c);
        return { order: Number(set.order) || 0, span: Math.min(COLUMNS, Number(/span (\d+)/.exec(set.gridColumnEnd)?.[1]) || COLUMNS) };
      });
      const seats: Seat[] = [];
      // Its rows: its height, its own space and the gap, as extra tracks.
      const rowsOf = (cell: HTMLElement, height: number) => {
        const s = spaceOf(cell);
        return Math.max(1, Math.ceil((height + s.top + s.bottom + gap) / ROW_UNIT));
      };
      list.forEach((cell, i) => {
        if (empty(cell, heights[i])) return;
        const s = spaceOf(cell);
        if (s.top) cell.style.marginTop = `${s.top}px`;
        // Top + bottom space and the grid gap ride in the row-span as extra
        // empty tracks; marginTop offsets the content, and the rest is a
        // bottom margin, so a centred cell (the header row's) centres in
        // its own tracks rather than in the gap below it too, which left
        // half the gap above it and half below (#852).
        const below = s.bottom + gap;
        if (below) cell.style.marginBottom = `${below}px`;
        seats.push({ cell, order: spans[i].order, span: spans[i].span, rows: rowsOf(cell, heights[i]), row: 0, col: 0 });
      });
      // In the order they're seen: a phone's own (#828) is set with CSS until
      // the page has loaded.
      seats.sort((a, b) => a.order - b.order);
      seat(seats, (s) => {
        s.rows = rowsOf(s.cell, s.cell.getBoundingClientRect().height);
      });
      // The gap under a section's last cards is the section's own.
      if (gap && grid.hasAttribute("data-area-grid") && heights.some((h) => h > 0)) grid.style.marginBottom = `-${gap}px`;
    } else {
      grid.style.removeProperty("grid-auto-rows");
      grid.style.rowGap = `${gap}px`;
      const heights = list.map((c) => c.getBoundingClientRect().height);
      list.forEach((cell, i) => {
        if (empty(cell, heights[i])) return;
        const s = spaceOf(cell);
        if (s.top) cell.style.marginTop = `${s.top}px`;
        if (s.right) cell.style.marginRight = `${s.right}px`;
        if (s.bottom) cell.style.marginBottom = `${s.bottom}px`;
        if (s.left) cell.style.marginLeft = `${s.left}px`;
      });
    }
    grid.style.removeProperty("min-height");
  };
  lay(grid);
}

// The cells a grid's layout goes by, its sections' cards (#829) among them.
export const gridCells = (grid: HTMLElement): HTMLElement[] => [
  ...(Array.from(grid.children) as HTMLElement[]),
  ...Array.from(grid.querySelectorAll<HTMLElement>("[data-area-grid] > *")),
];

// What the script before the grid leaves on it: for the one after it to say the
// grid is whole, and for useGridLayout to stop it.
export type Prepacked = HTMLElement & { __prepack?: { whole(): void; disconnect(): void } };

// Runs `pack` on the grid that comes after `script` as its cards arrive. A page
// comes in pieces, and the browser may paint after any of them: run once, from
// a script after the grid, it left the cards already in to be painted in source
// order, and then jump (#1311). What has arrived is laid out before each paint
// instead, and a card's place goes by those before it, so it stays there. One
// that changes size later (a slow card streaming in, the fonts arriving) is
// laid out too, until useGridLayout takes over. `fold` has the sections as this
// device left them (#829, areaFolds.ts), on any screen.
//
// `order`: the places on a wide screen, where phones have an order of their own
// (#828) and the page comes in that one. There a card may arrive after those it
// goes before, which aren't shown until it's in.
//
// Run as text, as packGrid is, so nothing in it is from outside it either.
function prepack(script: Element | null, pack: (grid: HTMLElement) => void, fold: ((grid: HTMLElement) => void) | null, order: number[] | null, tablet: string, large: string): void {
  if (!script || !script.parentNode) return;
  const packs = typeof ResizeObserver === "function" && matchMedia(tablet).matches;
  const waits = packs && order !== null && matchMedia(large).matches;
  if (!packs && !fold) return;
  let grid: Prepacked | null = null;
  let frame = 0;
  let watched = 0;
  const cards = () => Array.from(grid!.children) as HTMLElement[];
  const show = () => cards().forEach((c) => c.style.removeProperty("visibility"));
  // Leaves out those with one before them still to come; the last one in may
  // not be all there. By the order written on each: once it had been asked for
  // its style, a card that changes slowly would fade out rather than not be
  // shown.
  const hold = () => {
    const at = cards().map((c) => Number(c.style.getPropertyValue("--wide-order")));
    const there = at.slice(0, -1);
    const next = order!.find((n) => there.indexOf(n) < 0);
    cards().forEach((c, i) => {
      if (next !== undefined && at[i] >= next) c.style.visibility = "hidden";
      else c.style.removeProperty("visibility");
    });
  };
  const run = () => {
    try {
      if (fold) fold(grid!);
    } catch {}
    if (!sizes) return;
    try {
      pack(grid!);
    } catch {}
    const cells = grid!.querySelectorAll(":scope > *, [data-area-grid] > *");
    for (; watched < cells.length; watched++) sizes.observe(cells[watched]);
  };
  // Once before the next paint, however much changes until then.
  const soon = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(run);
  };
  const sizes = packs ? new ResizeObserver(soon) : null;
  let whole = false;
  const arrivals = new MutationObserver(() => {
    if (!grid) {
      grid = script.nextElementSibling as Prepacked | null;
      if (!grid) return;
      grid.__prepack = {
        whole() {
          whole = true;
          run();
          show();
        },
        disconnect() {
          arrivals.disconnect();
          if (sizes) sizes.disconnect();
          cancelAnimationFrame(frame);
          show();
        },
      };
      if (sizes) sizes.observe(grid);
      arrivals.disconnect();
      arrivals.observe(grid, { childList: true, subtree: true });
    }
    if (waits && !whole) hold();
    soon();
  });
  arrivals.observe(script.parentNode, { childList: true });
  // A page cut short has no script after the grid: what came of it is shown.
  if (waits)
    document.addEventListener("DOMContentLoaded", () => {
      whole = true;
      if (grid) show();
    });
}

// The inline scripts for just before the grid and just after it.
export function prepackScript(gap: number, foldKey?: string, order?: number[]): string {
  const pack = `function(g){(${packGrid.toString()})(g,${serializeForScript(gap)},true,!matchMedia("${LARGE_QUERY}").matches)}`;
  const fold = foldKey === undefined ? "null" : `function(g){(${applyFolds.toString()})(g,localStorage.getItem(${serializeForScript(foldKey)}))}`;
  return `(${prepack.toString()})(document.currentScript,${pack},${fold},${serializeForScript(order ?? null)},"${TABLET_QUERY}","${LARGE_QUERY}")`;
}
export const PREPACKED_SCRIPT = `(function(){var g=document.currentScript&&document.currentScript.previousElementSibling;g&&g.__prepack&&g.__prepack.whole()})()`;
