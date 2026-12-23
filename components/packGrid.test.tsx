import { afterEach, describe, expect, it, vi } from "vitest";
import { gridCells, packGrid, prepackScript } from "./packGrid";

// A grid of cells whose measured heights are given (jsdom lays nothing out).
function gridOf(heights: number[], space: Record<number, Record<string, string>> = {}) {
  const grid = document.createElement("div");
  heights.forEach((h, i) => {
    const cell = document.createElement("div");
    for (const [k, v] of Object.entries(space[i] ?? {})) cell.dataset[k] = v;
    cell.getBoundingClientRect = () => ({ height: h }) as DOMRect;
    grid.append(cell);
  });
  document.body.append(grid);
  return grid;
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("packGrid", () => {
  it("spans each cell by its height, its own space and the gap, on a large screen", () => {
    const grid = gridOf([100, 0, 40], { 2: { spaceTop: "8" } });
    packGrid(grid, 32, true);
    const [a, empty, c] = Array.from(grid.children) as HTMLElement[];
    expect(grid.style.gridAutoRows).toBe("4px");
    expect(a.style.gridRowEnd).toBe("span 33"); // (100 + 32) / 4
    expect(a.style.marginBottom).toBe("32px");
    expect(empty.style.position).toBe("absolute");
    expect(c.style.gridRowEnd).toBe("span 20"); // (40 + 8 + 32) / 4
    expect(c.style.marginTop).toBe("8px");
  });

  it("leaves rows to the gap in one column", () => {
    const grid = gridOf([100]);
    packGrid(grid, 24, false);
    expect(grid.style.rowGap).toBe("24px");
    expect((grid.children[0] as HTMLElement).style.gridRowEnd).toBe("");
  });
});

// A section's cell (#829): a title over a grid of its own.
function sectionOf(heights: number[], { open = true, title = 60 } = {}) {
  const cell = document.createElement("div");
  cell.dataset.open = String(open);
  cell.dataset.fold = "home/s";
  cell.innerHTML = `<h2><button aria-expanded="${open}"></button></h2>`;
  const inner = gridOf(heights);
  inner.dataset.areaGrid = "";
  cell.append(inner);
  // As tall as its rows come to, as a browser has it.
  const rows = () => (Array.from(inner.children) as HTMLElement[]).reduce((sum, c) => sum + 4 * Number(c.style.gridRowEnd.replace("span ", "")), 0);
  cell.getBoundingClientRect = () => ({ height: title + (cell.dataset.open === "true" ? rows() : 0) }) as DOMRect;
  return { cell, inner };
}

describe("a section's cards (#829)", () => {
  it("are laid out before the section is measured", () => {
    const grid = gridOf([100]);
    const { cell, inner } = sectionOf([100, 40]);
    grid.append(cell);
    packGrid(grid, 32, true);
    expect((inner.children[0] as HTMLElement).style.gridRowEnd).toBe("span 33");
    // The gap under its last row is the section's own.
    expect(inner.style.marginBottom).toBe("-32px");
    expect(grid.style.marginBottom).toBe("");
    // 60 + 4 * (33 + 18), as measured here, and the gap.
    expect(cell.style.gridRowEnd).toBe(`span ${(60 + 4 * 51 + 32) / 4}`);
    expect(gridCells(grid)).toEqual([...grid.children, ...inner.children]);
  });

  it("pull nothing up in one column, or with none to show", () => {
    const grid = gridOf([]);
    const { cell, inner } = sectionOf([100]);
    grid.append(cell);
    packGrid(grid, 32, true);
    packGrid(grid, 32, false);
    expect(inner.style.marginBottom).toBe("");
    const none = sectionOf([0]);
    grid.append(none.cell);
    packGrid(grid, 32, true);
    expect([inner.style.marginBottom, none.inner.style.marginBottom]).toEqual(["-32px", ""]);
  });

  it("wait while it's folded", () => {
    const grid = gridOf([]);
    const { cell, inner } = sectionOf([100], { open: false });
    grid.append(cell);
    packGrid(grid, 32, true);
    expect((inner.children[0] as HTMLElement).style.gridRowEnd).toBe("");
    expect(cell.style.gridRowEnd).toBe("span 23");
  });
});

describe("the grid's first layout, as an inline script (#957)", () => {
  const run = (grid: HTMLElement, gap: number, foldKey?: string) => {
    const script = document.createElement("script");
    grid.after(script);
    Object.defineProperty(document, "currentScript", { value: script, configurable: true });
    try {
      new Function(prepackScript(gap, foldKey))();
    } finally {
      Object.defineProperty(document, "currentScript", { value: null, configurable: true });
    }
  };

  it("lays out the grid before it on a large screen, and leaves its observer for the hook to stop", () => {
    const observed: Element[] = [];
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(el: Element) {
          observed.push(el);
        }
        disconnect() {}
      }
    );
    const grid = gridOf([100, 40]);
    run(grid, 32);
    expect((grid.children[0] as HTMLElement).style.gridRowEnd).toBe("span 33");
    expect(observed).toHaveLength(3);
    expect((grid as unknown as { __prepack?: unknown }).__prepack).toBeDefined();
  });

  it("has the sections as this device left them, on any screen (#829)", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const grid = gridOf([]);
    const { cell } = sectionOf([100], { open: false });
    grid.append(cell);
    const state = () => [cell.dataset.open, cell.querySelector("button")!.getAttribute("aria-expanded")];
    for (const [kept, now] of [
      [null, "false"],
      ['{"home/s":true}', "true"],
      ['{"home/s":false}', "false"],
      ['{"home/s":"yes","other/s":true}', "false"],
      ["not json", "false"],
      ["null", "false"],
    ] as const) {
      if (kept === null) localStorage.removeItem("folds");
      else localStorage.setItem("folds", kept);
      run(grid, 32, "folds");
      expect(state()).toEqual([now, now]);
    }
    localStorage.clear();
  });

  it("does nothing on a small screen, where the hook's first pass is the same as none", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("ResizeObserver", class {});
    const grid = gridOf([100]);
    run(grid, 32);
    expect(grid.style.gridAutoRows).toBe("");
  });
});
