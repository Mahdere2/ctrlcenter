import { applyFolds } from "./areaFolds";

// One pass of the dashboard grid's vertical layout (useGridLayout): each
// cell's row-span and margins from its measured height, its own space and
// the grid's gap. Self-contained, with nothing imported and nothing from
// around it, since the board also runs it as an inline script, as text, the
// moment its cells are in the page (#957): the first paint then puts the
// cards where they settle, rather than in source order until the page's
// script has loaded.
//
// Two modes, by viewport:
//  • pack (lg+): masonry. Rows become a fine track (4px) with no row-gap,
//    and each cell gets a row-span from its measured height plus the grid gap
//    and its own top/bottom space, so cards pack up the columns yet keep an
//    even, tunable gap.
//  • linear (below lg): a plain single-column grid — row-gap provides the
//    spacing and a cell's space is applied as margins.
//
// A section's cards (#829) are a grid of their own inside its cell, which is
// laid out first: the cell is as tall as that comes to.
export function packGrid(grid: HTMLElement, gap: number, pack: boolean): void {
  const ROW_UNIT = 4; // px per implicit row track in pack mode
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
  const empty = (cell: HTMLElement, height: number) => {
    if (height > 0) return false;
    const s = spaceOf(cell);
    if (s.top || s.right || s.bottom || s.left) return false;
    cell.style.position = "absolute";
    return true;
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
    list.forEach((cell) =>
      ["margin-top", "margin-right", "margin-bottom", "margin-left", "grid-row-end", "position"].forEach((prop) =>
        cell.style.removeProperty(prop)
      )
    );
    if (pack) {
      grid.style.gridAutoRows = `${ROW_UNIT}px`;
      grid.style.rowGap = "0px";
      // Read all heights first, then write spans — reflow at most twice.
      const heights = list.map((c) => c.getBoundingClientRect().height);
      list.forEach((cell, i) => {
        if (empty(cell, heights[i])) return;
        const s = spaceOf(cell);
        if (s.top) cell.style.marginTop = `${s.top}px`;
        if (s.left) cell.style.marginLeft = `${s.left}px`;
        if (s.right) cell.style.marginRight = `${s.right}px`;
        // Top + bottom space and the grid gap ride in the row-span as extra
        // empty tracks; marginTop offsets the content, and the rest is a
        // bottom margin, so a centred cell (the header row's) centres in
        // its own tracks rather than in the gap below it too, which left
        // half the gap above it and half below (#852).
        const below = s.bottom + gap;
        if (below) cell.style.marginBottom = `${below}px`;
        cell.style.gridRowEnd = `span ${Math.max(1, Math.ceil((heights[i] + s.top + below) / ROW_UNIT))}`;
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

// The inline script that runs `packGrid` on the grid just before it, on a
// large screen, and again as its cells resize (a slow card streaming in, the
// fonts arriving) until useGridLayout takes over and stops it. Before that,
// on any screen, `foldKey` has it open and fold the sections as this device
// left them (#829, components/areaFolds.ts).
export function prepackScript(gap: number, foldKey?: string): string {
  return (
    `(function(){var g=document.currentScript&&document.currentScript.previousElementSibling;if(!g)return;` +
    (foldKey === undefined ? "" : `try{(${applyFolds.toString()})(g,localStorage.getItem(${JSON.stringify(foldKey)}))}catch(e){}`) +
    `if(typeof ResizeObserver!=="function"||!matchMedia("(min-width: 1024px)").matches)return;` +
    `var p=(${packGrid.toString()}),f=0,run=function(){p(g,${JSON.stringify(gap)},true)};` +
    `try{run()}catch(e){return}` +
    `var ro=new ResizeObserver(function(){cancelAnimationFrame(f);f=requestAnimationFrame(run)});` +
    `ro.observe(g);var c=g.querySelectorAll(":scope > *, [data-area-grid] > *");for(var i=0;i<c.length;i++)ro.observe(c[i]);g.__prepack=ro})()`
  );
}
