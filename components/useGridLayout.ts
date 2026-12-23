"use client";

import { useEffect } from "react";
import { gridCells, packGrid } from "./packGrid";

// Owns the dashboard grid's vertical layout so React and this effect never
// fight over the same inline style. React sets each cell's explicit height
// (style.height) and data-space-* attributes; this effect sets everything else
// — the grid's auto-rows and row-gap, and each cell's row-span / margins.
//
// Two modes, by viewport (identical in the editor and the live page, so the
// editor previews exactly what ships):
//  • pack (lg+): masonry. Rows become a fine track (4px) with no row-gap,
//    and each cell gets a row-span from its measured height plus the grid gap
//    and its own top/bottom space, so cards pack up the columns yet keep an
//    even, tunable gap. Auto-placement is sparse (no dense flow — see
//    Dashboard), so cards stay in the order they're placed.
//  • linear (below lg): a plain single-column grid — row-gap provides the
//    spacing and a cell's space is applied as margins.
//
// Explicit heights work in both modes: React sizes the cell, we just measure it
// (pack) or leave it (linear). A cell taller than its content gives the card
// presence; the header widgets center their content in it (see Dashboard).
// Each pass is packGrid's, which the board also runs as an inline script
// before this has loaded (#957).
export function useGridLayout(
  ref: React.RefObject<HTMLDivElement | null>,
  gap: number,
  // Bumps whenever gap / heights / per-side space / edit mode / the cell set
  // change, so the layout is recomputed for the new values.
  signature: string,
  // One column, whatever the screen: the editor's picture of a phone (#828).
  linear = false
) {
  useEffect(() => {
    const grid = ref.current;
    if (!grid || typeof ResizeObserver === "undefined") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    let ro: ResizeObserver | null = null;
    let mo: MutationObserver | null = null;
    let frame = 0;

    const layout = () => packGrid(grid, gap, mq.matches && !linear);
    // The inline script's passes before this took over (#957) stop here.
    (grid as HTMLElement & { __prepack?: ResizeObserver }).__prepack?.disconnect();

    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(layout);
    };

    const observe = () => {
      ro?.disconnect();
      ro = new ResizeObserver(schedule);
      ro.observe(grid);
      for (const cell of gridCells(grid)) ro.observe(cell);
      layout();
    };

    observe();
    mo = new MutationObserver(observe); // cells come and go (shown/hidden/filtered)
    mo.observe(grid, { childList: true });
    for (const inner of grid.querySelectorAll("[data-area-grid]")) mo.observe(inner, { childList: true });
    mq.addEventListener("change", observe);

    // Only the observers stop here. The inline styles stay until the next
    // pass rewrites them (a signature change re-runs this effect, and its
    // layout() resets every one of them): stripping them between the two
    // would collapse the grid exactly as described above, before the lock
    // in layout() is in place. The unmount effect below takes them off.
    return () => {
      mq.removeEventListener("change", observe);
      ro?.disconnect();
      mo?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [ref, gap, signature, linear]);

  // Leave the grid as React rendered it once this hook is gone.
  useEffect(() => {
    const grid = ref.current;
    if (!grid) return;
    return () => {
      for (const el of [grid, ...grid.querySelectorAll<HTMLElement>("[data-area-grid]")])
        for (const prop of ["grid-auto-rows", "row-gap", "min-height", "margin-bottom"]) el.style.removeProperty(prop);
      for (const cell of gridCells(grid))
        for (const prop of ["margin-top", "margin-right", "margin-bottom", "margin-left", "grid-row-end", "position"])
          cell.style.removeProperty(prop);
    };
  }, [ref]);
}
