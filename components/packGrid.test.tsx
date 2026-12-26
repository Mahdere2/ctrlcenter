import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREPACKED_SCRIPT, gridCells, packGrid, prepackScript, type Prepacked } from "./packGrid";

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

  // A phone's own order leaves a card out of a tablet too (#828, #1173).
  it("gives no room to a card that's left out, whatever space is around it", () => {
    const grid = gridOf([100, 0], { 1: { spaceTop: "80" } });
    const out = grid.children[1] as HTMLElement;
    packGrid(grid, 32, true);
    expect(out.style.position).toBe("");
    out.style.display = "none";
    packGrid(grid, 32, true);
    expect(out.style.position).toBe("absolute");
    expect(out.style.gridRowStart).toBe("");
  });

  it("measures a card at the width the space beside it leaves", () => {
    const grid = gridOf([100, 40], { 0: { spaceLeft: "120" } });
    const card = grid.children[0] as HTMLElement;
    card.getBoundingClientRect = () => ({ height: card.style.marginLeft === "120px" ? 180 : 100 }) as DOMRect;
    packGrid(grid, 32, true);
    expect(card.style.gridRowEnd).toBe("span 53"); // (180 + 32) / 4
  });

  it("leaves rows to the gap in one column", () => {
    const grid = gridOf([100]);
    packGrid(grid, 24, false);
    expect(grid.style.rowGap).toBe("24px");
    expect((grid.children[0] as HTMLElement).style.gridRowEnd).toBe("");
  });
});

// Where each card goes: its column, and how far down (px) it starts. Its
// width in columns and its place in a phone's order are the stylesheet's to
// say, which jsdom has none of.
describe("where packGrid puts each card", () => {
  type Card = { h: number; span?: number; order?: number; fill?: true; wide?: number };
  const lay = (cards: Card[], { gap = 32, tablet = false } = {}) => {
    const grid = gridOf(cards.map((c) => c.h));
    const cells = [...grid.children] as HTMLElement[];
    cells.forEach((cell, i) => {
      if (cards[i].fill) cell.dataset.fill = "true";
      // `wide`: how tall it is across a tablet's whole row.
      cell.getBoundingClientRect = () => ({ height: cell.style.gridColumnEnd === "span 2" ? cards[i].wide : cards[i].h }) as DOMRect;
    });
    vi.stubGlobal("getComputedStyle", (el: HTMLElement) => {
      const { span = 24, order = 0 } = cards[cells.indexOf(el)];
      return { order: String(order), gridColumnEnd: `span ${span}` };
    });
    packGrid(grid, gap, true, tablet);
    return cells.map((c) => [Number(c.style.gridColumnStart) - 1, (Number(c.style.gridRowStart) - 1) * 4]);
  };
  const thirds = (...hs: number[]) => hs.map((h) => ({ h, span: 8 }));
  const halves = (...hs: number[]) => hs.map((h) => ({ h, span: 1 }));

  it("fills a row, then the next, under what's there", () => {
    expect(lay([{ h: 100, span: 14 }, { h: 100, span: 10 }, ...thirds(200, 200, 200), { h: 40 }])).toEqual([
      [0, 0],
      [14, 0],
      [0, 132],
      [8, 132],
      [16, 132],
      [0, 364],
    ]);
  });

  // #1187: the browser took whichever column was free first, so the card
  // after a slightly taller one went to its right, and the Tab key met the
  // right-hand one first.
  it("keeps the order across a row that's a little uneven", () => {
    expect(lay(thirds(112, 136, 112, 112, 112, 112)).map(([col]) => col)).toEqual([0, 8, 16, 0, 8, 16]);
    expect(lay(thirds(136, 112, 112, 112, 112, 112)).map(([col]) => col)).toEqual([0, 8, 16, 0, 8, 16]);
  });

  // #1173: a tablet's right-hand column sat a few pixels lower.
  it("starts cards of a row together when they're nearly level", () => {
    const at = lay(thirds(136, 136, 146, 112, 112, 112));
    expect(at.slice(3)).toEqual([
      [0, 180],
      [8, 180],
      [16, 180],
    ]);
    // One with a couple of lines more over it, too.
    expect(lay(thirds(100, 140, 100, 80, 80, 80)).slice(3)).toEqual([
      [0, 172],
      [8, 172],
      [16, 172],
    ]);
    // And leaves alone what's further apart.
    expect(lay(thirds(100, 200, 100, 80, 80)).slice(3)).toEqual([
      [0, 132],
      [16, 132],
    ]);
  });

  it("still packs short cards up beside a tall one", () => {
    expect(lay([{ h: 800, span: 12 }, { h: 200, span: 12 }, { h: 200, span: 12 }, { h: 100, span: 12 }])).toEqual([
      [0, 0],
      [12, 0],
      [12, 232],
      [12, 464],
    ]);
  });

  // One a card's height further down isn't in the row it follows.
  it("doesn't put a card along a row that has gone past it", () => {
    const at = lay([...thirds(500, 80, 700), { h: 420, span: 8 }, ...thirds(100, 100)]);
    expect(at).toEqual([
      [0, 0],
      [8, 0],
      [16, 0],
      [8, 112],
      [0, 564],
      [8, 564],
    ]);
  });

  it("doesn't put a card well above the one before it", () => {
    const rows = [149, 67, 160, 138, 153, 94];
    const at = lay([6, 16, 6, 12, 12, 6].map((span, i) => ({ span, h: rows[i] * 4 - 32 })));
    for (let i = 1; i < at.length; i++) expect(at[i][1]).toBeGreaterThanOrEqual(at[i - 1][1] - 48);
  });

  it("goes by a phone's own order while that's only the stylesheet's (#828)", () => {
    expect(lay([{ h: 100, span: 12, order: 2 }, { h: 40, order: 1 }, { h: 100, span: 12, order: 3 }])).toEqual([
      [0, 72],
      [0, 0],
      [12, 72],
    ]);
  });

  // #1173: a card with nothing beside it on a tablet, over one the board's
  // full width.
  it("has a tablet's last card take the whole row where that leaves no hole", () => {
    const full = { h: 100, span: 2 };
    expect(lay([...halves(200, 200), { h: 300, span: 1, fill: true, wide: 150 }, full], { tablet: true })).toEqual([
      [0, 0],
      [1, 0],
      [0, 232],
      [0, 232 + 184],
    ]);
    // Not where it fits beside the others.
    expect(lay([...halves(600, 200), { h: 300, span: 1, fill: true, wide: 150 }, full], { tablet: true })).toEqual([
      [0, 0],
      [1, 0],
      [1, 232],
      [0, 632],
    ]);
    // Nor on a wide screen, where a card is as wide as it was made.
    expect(lay([...thirds(100, 100, 100), { h: 100, span: 8, fill: true }, { h: 40 }])[3]).toEqual([0, 132]);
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
  const run = (code: string, put: (script: HTMLElement) => void) => {
    const script = document.createElement("script");
    put(script);
    Object.defineProperty(document, "currentScript", { value: script, configurable: true });
    try {
      new Function(code)();
    } finally {
      Object.defineProperty(document, "currentScript", { value: null, configurable: true });
    }
  };
  let frames: Map<number, () => void>;
  let observed: Element[];
  beforeEach(() => {
    frames = new Map();
    observed = [];
    let last = 0;
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => (frames.set(++last, f), last));
    vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(el: Element) {
          observed.push(el);
        }
        disconnect() {
          observed = [];
        }
      }
    );
  });
  // The page in pieces: `piece` puts some of it in, and what's painted then is
  // what a frame's callbacks have left. `whole` is the script after the grid.
  function board(...args: Parameters<typeof prepackScript>) {
    const grid = gridOf([]);
    run(prepackScript(...args), (script) => grid.before(script));
    // As it's parsed: the script is run before there's a grid.
    grid.remove();
    return {
      grid,
      piece: async (put: () => void) => {
        put();
        if (!grid.isConnected) document.body.append(grid);
        await Promise.resolve();
        const due = [...frames.values()];
        frames.clear();
        due.forEach((f) => f());
      },
      whole: async () => {
        await Promise.resolve();
        run(PREPACKED_SCRIPT, (script) => grid.after(script));
      },
    };
  }
  const cellOf = (height: number, order?: number) => {
    const cell = gridOf([height]).children[0] as HTMLElement;
    cell.parentElement!.remove();
    if (order !== undefined) cell.style.setProperty("--wide-order", String(order));
    return cell;
  };
  const places = (grid: HTMLElement) => (Array.from(grid.children) as HTMLElement[]).map((c) => [c.style.gridColumnStart, c.style.gridRowStart]);

  it("lays out the grid after it on a large screen, and leaves its observer for the hook to stop", async () => {
    const { grid, piece, whole } = board(32);
    await piece(() => grid.append(cellOf(100), cellOf(40)));
    await whole();
    expect((grid.children[0] as HTMLElement).style.gridRowEnd).toBe("span 33");
    expect(observed).toEqual([grid, ...grid.children]);
    (grid as Prepacked).__prepack!.disconnect();
    expect(observed).toEqual([]);
    grid.append(cellOf(40));
    await Promise.resolve();
    expect(frames.size).toBe(0);
  });

  // Painted with some of its cards in and none of them packed, a long board
  // jumped once the rest and the script after them were there.
  it("lays out what has arrived before each paint, where it stays (#1311)", async () => {
    vi.stubGlobal("getComputedStyle", () => ({ order: "0", gridColumnEnd: "span 12" }));
    const { grid, piece, whole } = board(32);
    await piece(() => grid.append(cellOf(400), cellOf(100)));
    expect(places(grid)).toEqual([["1", "1"], ["13", "1"]]);
    const first = places(grid);
    await piece(() => grid.append(cellOf(100), cellOf(100)));
    expect(places(grid)).toEqual([...first, ["13", "34"], ["13", "67"]]);
    const all = places(grid);
    await whole();
    expect(places(grid)).toEqual(all);
    expect(observed).toEqual([grid, ...grid.children]);
  });

  it("lays out a card again when more of it arrives", async () => {
    const { grid, piece } = board(32);
    const card = cellOf(20);
    await piece(() => grid.append(card));
    expect(card.style.gridRowEnd).toBe("span 13");
    card.getBoundingClientRect = () => ({ height: 100 }) as DOMRect;
    await piece(() => card.append(document.createElement("p")));
    expect(card.style.gridRowEnd).toBe("span 33");
  });

  // The page's own order is then the phone's (#828).
  it("shows a wide screen's cards once those before them are in, where phones have their own order", async () => {
    const shown = () => (Array.from(grid.children) as HTMLElement[]).map((c) => c.style.visibility !== "hidden");
    const { grid, piece, whole } = board(32, undefined, [0, 1, 2, 5]);
    // The last one in may be only half there.
    await piece(() => grid.append(cellOf(40, 0)));
    expect(shown()).toEqual([false]);
    await piece(() => grid.append(cellOf(40, 5), cellOf(40, 2)));
    expect(shown()).toEqual([true, false, false]);
    await piece(() => grid.append(cellOf(40, 1)));
    expect(shown()).toEqual([true, false, false, false]);
    await whole();
    expect(shown()).toEqual([true, true, true, true]);
  });

  it("can't be closed early by a value written into it", () => {
    expect(prepackScript(32, "</script><b>")).not.toContain("</script>");
  });

  it("shows what came of a page cut short", async () => {
    const { grid, piece } = board(32, undefined, [0, 1, 2]);
    await piece(() => grid.append(cellOf(40, 2), cellOf(40, 0)));
    expect((grid.children[0] as HTMLElement).style.visibility).toBe("hidden");
    document.dispatchEvent(new Event("DOMContentLoaded"));
    expect([...grid.children].map((c) => (c as HTMLElement).style.visibility)).toEqual(["", ""]);
  });

  it("shows them all where it's the phone's order, or once the hook takes over", async () => {
    const { grid, piece } = board(32, undefined, [0, 1]);
    await piece(() => grid.append(cellOf(40, 1)));
    expect((grid.children[0] as HTMLElement).style.visibility).toBe("hidden");
    (grid as Prepacked).__prepack!.disconnect();
    expect((grid.children[0] as HTMLElement).style.visibility).toBe("");
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("48rem") }));
    const tablet = board(32, undefined, [0, 1]);
    await tablet.piece(() => tablet.grid.append(cellOf(40, 1)));
    expect((tablet.grid.children[0] as HTMLElement).style.visibility).toBe("");
  });

  it("has the sections as this device left them, on any screen (#829)", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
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
      const { grid, piece } = board(32, "folds");
      const { cell } = sectionOf([100], { open: false });
      await piece(() => grid.append(cell));
      expect([cell.dataset.open, cell.querySelector("button")!.getAttribute("aria-expanded")]).toEqual([now, now]);
    }
    localStorage.clear();
  });

  // In pixels, a browser with its text set larger had 24 columns' places in
  // the two the stylesheet gives it there, most cards 0px wide.
  it("changes over where the stylesheet does, in rem", () => {
    expect(prepackScript(32)).toContain('"(min-width: 48rem)"');
    expect(prepackScript(32)).toContain('"(min-width: 64rem)"');
    expect(prepackScript(32)).not.toMatch(/min-width: \d+px/);
  });

  // #1173: a tablet held upright has two columns.
  it("lays out a tablet's two columns too", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("48rem") }));
    vi.stubGlobal("getComputedStyle", () => ({ order: "0", gridColumnEnd: "span 1" }));
    const { grid, piece } = board(32);
    await piece(() => grid.append(cellOf(100), cellOf(100), cellOf(40)));
    expect(places(grid)).toEqual([
      ["1", "1"],
      ["2", "1"],
      ["1", "34"],
    ]);
  });

  it("does nothing on a small screen, where the hook's first pass is the same as none", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const { grid, piece, whole } = board(32);
    await piece(() => grid.append(cellOf(100)));
    await whole();
    expect(grid.style.gridAutoRows).toBe("");
  });
});
