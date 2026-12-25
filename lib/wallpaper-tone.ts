// How bright and how dark a wallpaper gets (#1367), from a small copy of it:
// what a card's words have behind them, which the theme resolver
// (lib/theme-paint.ts wallLit) lifts quiet text by and keeps from behind a
// card as far as reading asks. Four colors with their opacity, as #rrggbbaa:
// the brightest and the darkest as a card's frost blurs them, then the same as
// they are. Opacity, as a pattern may leave the page's color to show.
export type WallpaperTone = [string, string, string, string];

type Cell = [number, number, number, number]; // red, green, blue (by its opacity), opacity

const linear = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
// How light a cell is over a page of black (0) or white (1).
function light([r, g, b, a]: Cell, page: 0 | 1): number {
  const over = (v: number) => linear(Math.min(1, v + page * (1 - a)));
  return 0.2126 * over(r) + 0.7152 * over(g) + 0.0722 * over(b);
}

function hex([r, g, b, a]: Cell): string {
  const part = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0");
  return `#${[r, g, b].map((v) => part(a ? v / a : 0)).join("")}${part(a)}`;
}

// The cell a share of the way from the darkest to the brightest over a page.
function at(cells: Cell[], page: 0 | 1, share: number): Cell {
  const lights = Float64Array.from(cells, (c) => light(c, page));
  const wanted = Float64Array.from(lights).sort()[Math.round((cells.length - 1) * share)];
  return cells[lights.indexOf(wanted)];
}

// The mean of a block of a grid, cut at its edges.
function mean(grid: Cell[], w: number, h: number, x0: number, y0: number, size: number, weigh: (dx: number, dy: number) => number = () => 1): Cell {
  const sum: Cell = [0, 0, 0, 0];
  let n = 0;
  for (let y = Math.max(0, y0); y < Math.min(h, y0 + size); y++) {
    for (let x = Math.max(0, x0); x < Math.min(w, x0 + size); x++) {
      const k = weigh(x - x0, y - y0);
      for (let i = 0; i < 4; i++) sum[i] += grid[y * w + x][i] * k;
      n += k;
    }
  }
  return sum.map((v) => v / n) as Cell;
}

// `data` is the copy's pixels (RGBA, a canvas's), `w` by `h`; `block` is how
// many of them a card's frost runs together, across.
export function toneOf(data: ArrayLike<number>, w: number, h: number, block: number): WallpaperTone {
  const pixels: Cell[] = [];
  for (let i = 0; i < w * h * 4; i += 4) {
    const a = data[i + 3] / 255;
    pixels.push([(data[i] / 255) * a, (data[i + 1] / 255) * a, (data[i + 2] / 255) * a, a]);
  }
  const bw = Math.ceil(w / block);
  const bh = Math.ceil(h / block);
  const blocks: Cell[] = [];
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) blocks.push(mean(pixels, w, h, x * block, y * block, block));
  // Each with its neighbors by half and at the corners by a quarter, as frost
  // runs over a block's edge.
  const soft = blocks.map((_, i) =>
    mean(blocks, bw, bh, (i % bw) - 1, Math.floor(i / bw) - 1, 3, (dx, dy) => (dx === 1 ? 2 : 1) * (dy === 1 ? 2 : 1))
  );
  // A point or two of light in a picture isn't what its words are over.
  return [hex(at(soft, 0, 1)), hex(at(soft, 1, 0)), hex(at(pixels, 0, 0.98)), hex(at(pixels, 1, 0.02))];
}
