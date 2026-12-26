import type { SceneId } from "@/lib/theme";
import { grainTile, paperTile } from "../scenes/texture";

// Noise's swatch: two tiles of its grain.
const SPECKS = {
  white: grainTile({ size: 120, seed: 3, from: 0.5, to: 1.7, ink: "white" }),
  black: grainTile({ size: 120, seed: 17, from: 0.5, to: 1.7 }),
};

// Vellum's: its fibres, white ones for a dark page and black for a light one.
const FIBRES = {
  white: paperTile({ size: 120, seed: 5, fibres: 20, ink: { color: "white", opacity: 0.2 } }),
  black: paperTile({ size: 120, seed: 8, fibres: 16, ink: { color: "black", opacity: 0.12 } }),
};

// The accent pair a swatch is painted in, plus the helpers every swatch
// shares: the live surface as its base (`var(--background)`, so every swatch
// tracks the current light/dark mode) and a translucent mix of a stop.
type Swatch = {
  from: string;
  to: string;
  bg: string;
  mix: (c: string, pct: number) => string;
};

// One comet in a box of `w` by `h` px, `x` and `y` of the way across and down:
// the head 3px in from its bottom left, and the tail from its top right corner
// as far as the head, in a box that much smaller.
function comet(color: string, mix: Swatch["mix"], w: number, h: number, x: number, y: number): string {
  const [tw, th] = [w - 3, h - 3];
  const angle = 180 + (Math.atan2(tw, th) * 180) / Math.PI;
  return [
    `radial-gradient(circle at 3px ${th}px, ${color} 1.25px, ${mix(color, 35)} 1.75px, transparent 3px) ${x * 100}% ${y * 100}% / ${w}px ${h}px no-repeat`,
    `conic-gradient(from ${(angle - 3).toFixed(1)}deg at 100% 0, transparent, ${mix(color, 75)} 2.5deg 3.5deg, transparent 6deg) calc(${x * 100}% + ${(3 * (1 - x)).toFixed(2)}px) calc(${y * 100}% - ${(3 * y).toFixed(2)}px) / ${tw}px ${th}px no-repeat`,
  ].join(", ");
}

// A small representative gradient for each scene's picker swatch, recolored
// live by the active accent. Typed over every SceneId, so a scene without a
// swatch fails `npm run typecheck` instead of silently borrowing another's.
const SCENE_SWATCHES: Record<SceneId, (s: Swatch) => string> = {
  none: ({ bg }) => bg,
  aurora: ({ from, to, bg }) =>
    `radial-gradient(60% 70% at 30% 20%, ${from}, transparent 60%), radial-gradient(60% 70% at 75% 80%, ${to}, transparent 60%), ${bg}`,
  // The light from above, and the snow that drifts down through it.
  abyss: ({ from, bg, mix }) =>
    [
      ...[[12, 62, 85], [27, 34, 60], [38, 80, 70], [53, 55, 90], [68, 84, 60], [77, 42, 75], [91, 68, 85]].map(
        ([x, y, pct], i) => `radial-gradient(${i % 2 ? "1px 1px" : "1.5px 1.5px"} at ${x}% ${y}%, ${mix(from, pct)} 60%, transparent)`
      ),
      `radial-gradient(120% 90% at 50% -10%, ${from}, transparent 60%)`,
      bg,
    ].join(", "),
  nebula: ({ from, to, bg }) =>
    `radial-gradient(45% 55% at 22% 28%, ${from}, transparent 60%), radial-gradient(50% 60% at 75% 68%, ${to}, transparent 60%), radial-gradient(40% 50% at 55% 45%, ${from}, transparent 65%), radial-gradient(35% 45% at 40% 80%, ${to}, transparent 65%), ${bg}`,
  grid: ({ from, bg, mix }) =>
    `linear-gradient(to top, ${mix(from, 50)}, transparent 55%), repeating-linear-gradient(90deg, ${mix(from, 55)} 0 1px, transparent 1px 9px), repeating-linear-gradient(0deg, ${mix(from, 55)} 0 1px, transparent 1px 9px), ${bg}`,
  starfield: ({ from, to, bg, mix }) =>
    `linear-gradient(54deg, transparent 48%, ${mix(from, 45)} 49% 51%, transparent 52%), radial-gradient(1.5px 1.5px at 22% 32%, ${from}, transparent), radial-gradient(2px 2px at 50% 80%, ${from}, transparent), radial-gradient(1.5px 1.5px at 62% 58%, ${to}, transparent), radial-gradient(2px 2px at 82% 26%, ${from}, transparent), radial-gradient(1.5px 1.5px at 42% 78%, ${to}, transparent), ${bg}`,
  waves: ({ from, to, bg, mix }) =>
    `linear-gradient(to top, ${mix(from, 52)}, transparent 45%), linear-gradient(to top, ${mix(to, 32)}, transparent 65%), ${bg}`,
  rays: ({ from, bg, mix }) =>
    `repeating-conic-gradient(from 0deg at 50% -12%, ${mix(from, 65)} 0 3deg, transparent 3deg 12deg), ${bg}`,
  traces: ({ from, to, bg, mix }) =>
    [
      `radial-gradient(circle, ${from} 55%, transparent 60%) 12% 40% / 7px 7px no-repeat`,
      `radial-gradient(circle, ${to} 55%, transparent 60%) 84% 78% / 7px 7px no-repeat`,
      `linear-gradient(${mix(from, 55)}, ${mix(from, 55)}) 12% 40% / 44% 2px no-repeat`,
      `linear-gradient(${mix(from, 55)}, ${mix(from, 55)}) 56% 40% / 2px 40% no-repeat`,
      `linear-gradient(${mix(to, 50)}, ${mix(to, 50)}) 40% 78% / 44% 2px no-repeat`,
      bg,
    ].join(", "),
  dots: ({ from, bg, mix }) => `radial-gradient(${mix(from, 70)} 1px, transparent 1.5px) 0 0 / 6px 6px, ${bg}`,
  horizon: ({ from, to, bg, mix }) =>
    `linear-gradient(${mix(from, 90)}, ${mix(from, 90)}) 0 62% / 100% 1px no-repeat, radial-gradient(circle at 50% 68%, ${from}, ${mix(to, 55)} 32%, transparent 52%), linear-gradient(to top, ${mix(to, 25)} 38%, transparent 38%), ${bg}`,
  orbit: ({ from, to, bg, mix }) =>
    `radial-gradient(circle at 72% 34%, ${from} 4%, transparent 5.5%, transparent 17%, ${mix(from, 70)} 18%, transparent 19.5%, transparent 37%, ${mix(to, 55)} 38%, transparent 39.5%, transparent 57%, ${mix(from, 45)} 58%, transparent 59.5%), ${bg}`,
  peaks: ({ from, to, bg, mix }) =>
    `linear-gradient(155deg, transparent 52%, ${mix(to, 30)} 52.5%), linear-gradient(205deg, transparent 55%, ${mix(from, 45)} 55.5%), linear-gradient(160deg, transparent 68%, ${mix(from, 65)} 68.5%), ${bg}`,
  rain: ({ from, to, bg, mix }) =>
    `repeating-linear-gradient(100deg, transparent 0 5px, ${mix(from, 55)} 5px 6px, transparent 6px 13px, ${mix(to, 40)} 13px 14px), ${bg}`,
  fireflies: ({ from, to, bg }) =>
    `radial-gradient(4px 4px at 24% 38%, ${from}, transparent), radial-gradient(3px 3px at 64% 26%, ${to}, transparent), radial-gradient(4.5px 4.5px at 82% 66%, ${from}, transparent), radial-gradient(3px 3px at 44% 74%, ${to}, transparent), radial-gradient(2.5px 2.5px at 12% 72%, ${from}, transparent), ${bg}`,
  blueprint: ({ from, to, bg, mix }) =>
    `radial-gradient(circle at 70% 42%, transparent 26%, ${mix(to, 70)} 27%, transparent 29%), repeating-linear-gradient(90deg, ${mix(from, 35)} 0 1px, transparent 1px 7px), repeating-linear-gradient(0deg, ${mix(from, 35)} 0 1px, transparent 1px 7px), ${bg}`,
  prisms: ({ from, to, bg, mix }) =>
    `conic-gradient(from 205deg at 30% 42%, ${mix(from, 60)} 0 55deg, transparent 55deg), conic-gradient(from 20deg at 68% 64%, ${mix(to, 50)} 0 48deg, transparent 48deg), conic-gradient(from 120deg at 84% 22%, ${mix(from, 40)} 0 60deg, transparent 60deg), ${bg}`,
  petals: ({ from, to, bg, mix }) =>
    `radial-gradient(5px 3px at 22% 30%, ${from} 70%, transparent), radial-gradient(4px 2.5px at 46% 62%, ${mix(from, 75)} 70%, transparent), radial-gradient(5px 3px at 68% 26%, ${to} 70%, transparent), radial-gradient(4px 2.5px at 84% 70%, ${mix(from, 70)} 70%, transparent), radial-gradient(4.5px 3px at 32% 82%, ${mix(to, 70)} 70%, transparent), radial-gradient(4px 2.5px at 58% 44%, ${mix(from, 60)} 70%, transparent), ${bg}`,
  // Each a head and the tail behind it, up to the right, in a box of its own
  // that holds all of both (#1371): the tail is a wedge from its far end, and
  // fades toward it.
  comets: ({ from, to, bg, mix }) =>
    [
      comet(from, mix, 26, 16, 0.22, 0.35),
      comet(to, mix, 20, 12, 0.76, 0.82),
      comet(from, mix, 14, 9, 0.88, 0.12),
      bg,
    ].join(", "),
  topography: ({ from, to, bg, mix }) =>
    `repeating-radial-gradient(circle at 30% 45%, ${mix(from, 55)} 0 1px, transparent 1px 7px), repeating-radial-gradient(circle at 80% 70%, ${mix(to, 45)} 0 1px, transparent 1px 7px), ${bg}`,
  snow: ({ from, to, bg, mix }) =>
    `radial-gradient(2.5px 2.5px at 18% 24%, ${mix(from, 85)}, transparent), radial-gradient(2px 2px at 42% 56%, ${mix(to, 70)}, transparent), radial-gradient(3px 3px at 66% 32%, ${mix(from, 90)}, transparent), radial-gradient(2px 2px at 84% 72%, ${mix(from, 65)}, transparent), radial-gradient(2.5px 2.5px at 30% 80%, ${mix(from, 75)}, transparent), radial-gradient(2px 2px at 58% 12%, ${mix(to, 60)}, transparent), ${bg}`,
  embers: ({ from, to, bg, mix }) =>
    `radial-gradient(4px 4px at 24% 70%, ${from} 35%, ${mix(from, 40)} 55%, transparent), radial-gradient(3.5px 3.5px at 62% 58%, ${from} 35%, ${mix(from, 40)} 55%, transparent), radial-gradient(3px 3px at 44% 40%, ${mix(to, 85)} 35%, ${mix(to, 35)} 55%, transparent), radial-gradient(2.5px 2.5px at 80% 30%, ${mix(to, 70)} 35%, transparent), radial-gradient(2px 2px at 34% 16%, ${mix(to, 50)} 35%, transparent), linear-gradient(to top, ${mix(from, 55)}, transparent 55%), ${bg}`,
  bokeh: ({ from, to, bg, mix }) =>
    `radial-gradient(circle at 28% 40%, ${mix(from, 35)} 0 9px, ${mix(from, 60)} 9.5px 10.5px, transparent 11px), radial-gradient(circle at 66% 62%, ${mix(to, 30)} 0 7px, ${mix(to, 55)} 7.5px 8.5px, transparent 9px), radial-gradient(circle at 82% 26%, ${mix(from, 30)} 0 5px, ${mix(from, 55)} 5.5px 6.5px, transparent 7px), ${bg}`,
  beams: ({ from, to, bg, mix }) =>
    `linear-gradient(115deg, transparent 18%, ${mix(from, 45)} 22% 30%, transparent 34% 48%, ${mix(to, 35)} 52% 58%, transparent 62% 76%, ${mix(from, 30)} 80% 84%, transparent 88%), ${bg}`,
  bubbles: ({ from, to, bg, mix }) =>
    `radial-gradient(circle at 30% 60%, transparent 6px, ${mix(from, 70)} 6.5px 7.5px, transparent 8px), radial-gradient(circle at 60% 34%, transparent 4px, ${mix(to, 60)} 4.5px 5.5px, transparent 6px), radial-gradient(circle at 80% 68%, transparent 5px, ${mix(from, 55)} 5.5px 6.5px, transparent 7px), radial-gradient(circle at 46% 78%, transparent 3px, ${mix(to, 50)} 3.5px 4.5px, transparent 5px), ${bg}`,
  // Four columns of dashes falling from the top to different depths, each
  // capped by a solid lit head at its lower end (the scene's signature).
  glyphs: ({ from, to, bg, mix }) =>
    [
      `linear-gradient(${to}, ${to}) 10% 60% / 2px 4px no-repeat`,
      `linear-gradient(${to}, ${to}) 34% 85% / 2px 4px no-repeat`,
      `linear-gradient(${to}, ${to}) 58% 45% / 2px 4px no-repeat`,
      `linear-gradient(${to}, ${to}) 82% 72% / 2px 4px no-repeat`,
      `repeating-linear-gradient(0deg, ${mix(from, 70)} 0 2px, transparent 2px 5px) 10% 0 / 2px 60% no-repeat`,
      `repeating-linear-gradient(0deg, ${mix(from, 50)} 0 2px, transparent 2px 5px) 34% 0 / 2px 85% no-repeat`,
      `repeating-linear-gradient(0deg, ${mix(from, 60)} 0 2px, transparent 2px 5px) 58% 0 / 2px 45% no-repeat`,
      `repeating-linear-gradient(0deg, ${mix(from, 55)} 0 2px, transparent 2px 5px) 82% 0 / 2px 72% no-repeat`,
      bg,
    ].join(", "),
  // The still sheets (#836), each a little louder than the scene so it reads
  // at this size. Vellum: its own fibres, lit from the top left corner and
  // shaded in the far one, white and black so either mode shows both.
  vellum: ({ bg }) =>
    [
      `${FIBRES.white.image} 0 0 / ${FIBRES.white.size}px ${FIBRES.white.size}px`,
      `${FIBRES.black.image} 0 0 / ${FIBRES.black.size}px ${FIBRES.black.size}px`,
      `radial-gradient(120% 150% at 0% 0%, rgb(255 255 255 / 0.18), transparent 70%)`,
      `radial-gradient(110% 150% at 100% 100%, rgb(0 0 0 / 0.1), transparent 70%)`,
      bg,
    ].join(", "),
  wash: ({ from, to, bg, mix }) =>
    `linear-gradient(155deg, ${mix(from, 24)}, transparent 55%, ${mix(to, 14)}), ${bg}`,
  // Squares half the size of Blueprint's, a heavier line every fifth, no marks.
  graph: ({ from, bg, mix }) =>
    [
      `repeating-linear-gradient(90deg, ${mix(from, 26)} 0 1px, transparent 1px 20px)`,
      `repeating-linear-gradient(0deg, ${mix(from, 26)} 0 1px, transparent 1px 20px)`,
      `repeating-linear-gradient(90deg, ${mix(from, 10)} 0 1px, transparent 1px 4px)`,
      `repeating-linear-gradient(0deg, ${mix(from, 10)} 0 1px, transparent 1px 4px)`,
      bg,
    ].join(", "),
  // The scene's own grain, drawn rather than masked: white specks, which
  // show on a dark page, over black ones, which show on a light one.
  noise: ({ from, bg, mix }) =>
    [
      `${SPECKS.white.image} 0 0 / ${SPECKS.white.size}px ${SPECKS.white.size}px`,
      `${SPECKS.black.image} 0 0 / ${SPECKS.black.size}px ${SPECKS.black.size}px`,
      `linear-gradient(${mix(from, 6)}, ${mix(from, 6)})`,
      bg,
    ].join(", "),
};

// `bg`: what it's drawn on, the page's color unless a wallpaper is under it.
export function scenePreview(id: SceneId, from: string, to: string, bg = "var(--background)"): string {
  return SCENE_SWATCHES[id]({
    from,
    to,
    bg,
    mix: (c, pct) => `color-mix(in srgb, ${c} ${pct}%, transparent)`,
  });
}
