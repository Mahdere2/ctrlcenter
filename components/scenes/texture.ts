import type { CSSProperties } from "react";
import { themePaint } from "@/lib/theme-paint";
import type { SceneLook, SceneProps } from "./index";

// What the still sheets are made of (#836: Vellum, Wash, Graph paper, Noise).
// Each texture is a small SVG picture written here, in code, and repeated as
// a CSS mask over a layer of the theme's own colour (.scene-tile in
// app/globals.css). A picture in a url() can't read the page's variables, so
// the mask carries only the shape and the layer under it the colour, one for
// each mode, and the stylesheet picks: a first paint is right whichever mode
// the visitor gets. Nothing is downloaded. The browser draws a tile once and repeats the bitmap on a
// layer that never changes, so nothing is repainted as the page scrolls.
//
// Every tile's side is a multiple of 60px: 60 times a zoom step (every one
// Chrome and Safari offer from 25% to 500%, and all of Firefox's but 67%
// and 133%), on a 1x or a 2x screen, is a whole number of device pixels, so
// tiles meet without a seam and a line never drifts across the pixel grid
// from one tile to the next.
//
// How strong a sheet may be is set by the text over it (#836). A card's
// glass shows the page behind it, and the faintest ink in use sits only a
// few percent over 4.5:1 there, so a mark that takes the page toward the ink
// (lighter on a dark page, darker on a light one) is kept sparse, and as
// faint as the page and the palette need (`inked` below). A mark that takes
// it the other way costs text nothing: `relief`, white on a light page and
// black on a dark one, which is where a sheet gets most of what shows of it
// in light mode.

export type Tile = { image: string; size: number };

// A picture as a CSS url(). Attributes are single-quoted, and the quote is
// escaped along with the three characters a data: address would trip on:
// React writes an apostrophe in a style attribute as six characters.
const asUrl = (svg: string) =>
  `url("data:image/svg+xml,${svg.replace(/[%#<>']/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}")`;

const svg = (size: number, body: string) =>
  `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'>${body}</svg>`;

const round = (n: number, places = 2) => String(Math.round(n * 10 ** places) / 10 ** places);

export type Rgb = [number, number, number];

// One channel of a colour (0 to 1) as light, the way contrast counts it.
export const linear = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

// A colour's relative luminance, as contrast is worked out with.
export function luminance(rgb: Rgb): number {
  return 0.2126 * linear(rgb[0] / 255) + 0.7152 * linear(rgb[1] / 255) + 0.0722 * linear(rgb[2] / 255);
}

export const mix = (a: Rgb, b: Rgb, share: number) => a.map((v, c) => v + (b[c] - v) * share) as Rgb;

// How far along `at` (a share of whatever it mixes, up to `most`) the page
// may go for its contrast with the text on it to change by `budget`: a share
// of what the contrast formula measures, a colour's luminance plus 0.05.
export function reach(page: Rgb, at: (share: number) => Rgb, budget: number, most = 0.3): number {
  const bare = luminance(page) + 0.05;
  const cost = (share: number) => Math.abs((luminance(at(share)) + 0.05) / bare - 1);
  if (cost(most) <= budget) return most;
  let low = 0;
  let high = most;
  for (let i = 0; i < 16; i++) {
    const mid = (low + high) / 2;
    if (cost(mid) > budget) high = mid;
    else low = mid;
  }
  return low;
}

// What the page-colour wash over every scene on a light page (SceneLayer)
// leaves of a scene.
export const THROUGH_LIGHT_WASH = 0.6;

// The most one pixel of a sheet may take from the contrast of the text over
// it. The faintest text that sits on the page itself, with no card's fill
// or blur between, reads at about 4.9:1 on a dark page and 4.8:1 on a light
// one, so this keeps it at 4.5:1 even where a line or a speck runs behind a
// letter. (The stock dark look is weighed with its off-white #f4f4f6 and
// painted in the stylesheet's white, which takes 0.2% more.)
export const PEAK = { dark: 0.085, light: 0.06 };

// How many times its budget a sheet may take under this text. White on
// black, or black on white, has its quiet text at 7:1 rather than 4.5:1
// (lib/theme-paint.ts, inkLift), so a sheet can be twice as plain there and
// leave it over 6:1. It needs to be: a black or a white page has no colour
// of its own to tint.
export function spare({ pageColor, inkColor }: Pick<SceneLook, "pageColor" | "inkColor">): number {
  const page = themePaint.hexToRgb(pageColor);
  const ink = themePaint.hexToRgb(inkColor);
  if (!page || !ink) return 1;
  const [low, high] = [luminance(page) + 0.05, luminance(ink) + 0.05].sort((a, b) => a - b);
  return high / low > 20.9 ? 2 : 1;
}

// The accent's hue and saturation at a lightness part-way to DEEP's: deep
// enough that a violet and a lime light are both plainly their colour.
const DEEP = { share: 0.45, lightness: 0.32 };
export function deepened(accent: Rgb): Rgb {
  const [r, g, b] = accent.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = ((max + min) / 2) * DEEP.share + DEEP.lightness * (1 - DEEP.share);
  if (max === min) return [l * 255, l * 255, l * 255];
  const d = max - min;
  const s = max + min > 1 ? d / (2 - max - min) : d / (max + min);
  const h = (max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number) => {
    const u = (t + 1) % 1;
    return 255 * (u < 1 / 6 ? p + (q - p) * 6 * u : u < 1 / 2 ? q : u < 2 / 3 ? p + (q - p) * (2 / 3 - u) * 6 : p);
  };
  return [channel(h + 1 / 3), channel(h), channel(h - 1 / 3)];
}

// The colour of a sheet's marks toward the ink: the ink leaning `lean` of
// the way to the accent, the way squared paper is printed in a pale colour,
// and as opaque as PEAK allows on this page, a tenth at most (a fifth where
// the text has as much again to spare). A lime accent
// on a slate page shows more per percent than a violet one on black, so it
// gets fewer percent, and every palette's text gives up the same.
// `share` thins them, for marks that cross others.
export function inked(
  look: Pick<SceneLook, "mode" | "light" | "pageColor" | "inkColor" | "accentFrom">,
  lean: number,
  share = 1
): string {
  const css = (pct: number) =>
    `color-mix(in srgb, color-mix(in srgb, var(--scene-from) ${Math.round(lean * 100)}%, var(--fg)) ${pct}%, transparent)`;
  const page = themePaint.hexToRgb(look.pageColor);
  const ink = themePaint.hexToRgb(look.inkColor);
  const accent = themePaint.hexToRgb(look.accentFrom);
  // A colour that isn't #rrggbb can't be weighed: faint enough for any.
  if (!page || !ink || !accent) return css(4);
  // --scene-from is the accent in dark mode and the accent deepened in light,
  // whatever the page's colour is there.
  const tint = look.mode === "light" ? (themePaint.deepenForLight(look.accentFrom).split(",").map(Number) as Rgb) : accent;
  const mark = mix(ink, tint, lean);
  const through = look.light ? THROUGH_LIGHT_WASH : 1;
  const alpha = reach(page, (a) => mix(page, mark, a * through), (look.light ? PEAK.light : PEAK.dark) * spare(look), 0.1 * spare(look));
  return css(Math.floor(alpha * share * 1000) / 10);
}

// The ink, as thick as takes `budget` of the text's contrast: a sheet's
// shade on a light page.
export function shaded(look: Pick<SceneLook, "light" | "pageColor" | "inkColor">, budget: number): string {
  const css = (pct: number) => `color-mix(in srgb, var(--fg) ${pct}%, transparent)`;
  const page = themePaint.hexToRgb(look.pageColor);
  const ink = themePaint.hexToRgb(look.inkColor);
  if (!page || !ink) return css(1);
  const through = look.light ? THROUGH_LIGHT_WASH : 1;
  return css(Math.floor(reach(page, (a) => mix(page, ink, a * through), budget * spare(look)) * 1000) / 10);
}

// A sheet's light on a dark page: the ink leaning well toward the accent,
// deepened, as thick as takes `budget` of the text's contrast. Contrast
// counts how bright a colour is and hardly how blue or red, so a light with
// some colour in it is seen where a grey one that costs the same isn't.
const LAMP = 0.7;
export function lamp(look: Pick<SceneLook, "pageColor" | "inkColor" | "accentFrom">, budget: number): string {
  const page = themePaint.hexToRgb(look.pageColor);
  const ink = themePaint.hexToRgb(look.inkColor);
  const accent = themePaint.hexToRgb(look.accentFrom);
  if (!page || !ink || !accent) return "color-mix(in srgb, var(--fg) 1%, transparent)";
  const color = mix(ink, deepened(accent), LAMP);
  const alpha = reach(page, (a) => mix(page, color, a), budget * spare(look));
  return `rgb(${color.map((v) => round(v, 0)).join(" ")} / ${Math.floor(alpha * 1000) / 1000})`;
}

// The colour that costs text nothing: lighter than a light page, darker than
// a dark one. Black over a page that is nearly black hardly shows, and over
// a slate one shows as pepper, so on a dark page it is thinned until it
// takes at most DEPTH levels (of 255) off the page's brightest channel.
const DEPTH = 8;
export function relief(light: boolean, alpha: number, pageColor: string): string {
  if (light) return `rgb(255 255 255 / ${alpha})`;
  const page = themePaint.hexToRgb(pageColor);
  if (!page) return `rgb(0 0 0 / ${alpha})`;
  return `rgb(0 0 0 / ${round(Math.min(alpha, DEPTH / Math.max(...page, 1)), 3)})`;
}

// A value for each mode, as the variables the stylesheet picks from.
export const eitherMode = (dark: string, light: string) =>
  ({ "--on-dark": dark, "--on-light": light }) as CSSProperties;

// The style of a .scene-tile layer: its colour shows where the tile is opaque.
// Tiles start at the layer's top left corner, so a layer that grows (a
// phone's address bar hiding) uncovers more of the sheet instead of moving
// it.
export function tiled(tile: Tile, looks: SceneProps["looks"], color: (look: SceneLook) => string): CSSProperties {
  return {
    "--tile": tile.image,
    "--tile-size": `${tile.size}px`,
    ...eitherMode(color(looks.dark), color(looks.light)),
  } as CSSProperties;
}

// Noise as a filter over the tile: how opaque each pixel is, a speck a
// pixel or so across. `from` and `to` are the noise values (0 to 1, most
// near the middle) that become clear and solid, so `from: 0.5` leaves half
// the pixels untouched. The noise wraps at the tile's edges (stitchTiles),
// and `seed` gives two tiles different noise.
const noise = (seed: number, from: number, to: number) => {
  const gain = 1 / (to - from);
  return (
    `<filter id='n' x='0' y='0' width='100%' height='100%'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='1' seed='${seed}' stitchTiles='stitch'/>` +
    `<feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${round(gain)} ${round(-from * gain)}'/>` +
    `</filter>`
  );
};

// The same numbers every time: a tile is the same on the server and in the
// browser, and from one visit to the next.
function sequence(seed: number): () => number {
  let state = Math.imul(seed, 0x9e3779b1) >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

// An even, fine grain. As a mask only how opaque a speck is counts; drawn
// as a picture (the picker's swatch), the specks are black, or white with
// `ink`.
export function grainTile(opts: { size: number; seed: number; from: number; to: number; ink?: "white" }): Tile {
  const { size, seed, from, to, ink } = opts;
  const filter = noise(seed, from, to);
  return {
    size,
    image: asUrl(
      svg(
        size,
        `${ink ? filter.replace(/values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 /, "values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 ") : filter}<rect width='${size}' height='${size}' filter='url(#n)'/>`
      )
    ),
  };
}

// A sheet of paper: short fibres lying every way, a few of them long, and
// with `tooth` a fine grain under them. A fibre that runs off the right or
// the bottom edge comes back in at the left or the top. No fibre is thinner
// than a pixel, so the most opaque a fibre gets is the same on a 1x screen
// as on a 2x one, and the layer's colour says how strong that is.
// `ink` draws the fibres rather than masking with them, for the swatch.
export function paperTile(opts: {
  size: number;
  seed: number;
  fibres: number;
  tooth?: boolean;
  ink?: { color: "white" | "black"; opacity: number };
}): Tile {
  const { size, seed, fibres, tooth, ink } = opts;
  const next = sequence(seed);
  // Three weights of fibre, each one path.
  const weights = [
    { width: 1.4, opacity: 1, d: "" },
    { width: 1.2, opacity: 0.75, d: "" },
    { width: 1.8, opacity: 0.5, d: "" },
  ];
  for (let i = 0; i < fibres; i++) {
    const length = 6 + next() * next() * 34;
    const angle = next() * Math.PI;
    const bow = (next() - 0.5) * 0.6 * length;
    const dx = Math.cos(angle) * length;
    const dy = Math.sin(angle) * length;
    const cx = dx / 2 - Math.sin(angle) * bow;
    const cy = dy / 2 + Math.cos(angle) * bow;
    // Its box starts inside the tile, so the copies below cover what leaves.
    const x = next() * size - Math.min(0, dx, cx);
    const y = next() * size - Math.min(0, dy, cy);
    weights[i % weights.length].d += `M${round(x, 1)} ${round(y, 1)}q${round(cx, 1)} ${round(cy, 1)} ${round(dx, 1)} ${round(dy, 1)}`;
  }
  const ground = tooth ? `${noise(seed, 0.5, 1)}<rect width='${size}' height='${size}' filter='url(#n)'/>` : "";
  return {
    size,
    image: asUrl(
      svg(
        size,
        ground +
          `<g id='f' fill='none' stroke='${ink?.color ?? "white"}' stroke-linecap='round'${ink ? ` opacity='${ink.opacity}'` : ""}>` +
          weights.map((w) => `<path stroke-width='${w.width}' stroke-opacity='${w.opacity}' d='${w.d}'/>`).join("") +
          `</g><use href='#f' x='-${size}'/><use href='#f' y='-${size}'/><use href='#f' x='-${size}' y='-${size}'/>`
      )
    ),
  };
}

// Squared paper: a thin line every `cell` pixels and a heavier one every
// `every` cells, which is the tile. Each line sits on a whole pixel; `shift`
// moves them all down and right by that many, for the line's relief.
export function squaredTile(opts: { cell: number; every: number; thin: number; shift?: number }): Tile {
  const { cell, every, thin, shift = 0 } = opts;
  const size = cell * every;
  const at = (i: number) => i * cell + shift + 0.5;
  let fine = "";
  for (let i = 1; i < every; i++) fine += `M${at(i)} 0v${size}M0 ${at(i)}h${size}`;
  return {
    size,
    image: asUrl(
      svg(
        size,
        `<g fill='none' stroke='#fff'><path stroke-opacity='${thin}' d='${fine}'/>` +
          `<path d='M${at(0)} 0v${size}M0 ${at(0)}h${size}'/></g>`
      )
    ),
  };
}
