import { themePaint } from "@/lib/theme-paint";
import type { SceneLook, SceneProps } from "./index";
import { deepened, eitherMode, grainTile, linear, luminance, mix, reach, relief, spare, THROUGH_LIGHT_WASH, tiled, type Rgb } from "./texture";

// The dither: a grain too faint to see as one.
const DITHER = grainTile({ size: 240, seed: 5, from: 0.3, to: 0.7 });

// How much of the text's contrast the wash may take where it is strongest,
// as a share of what the contrast formula measures (a colour's luminance
// plus 0.05). A dark page is lifted by this much, and a speck of the dither
// by up to 4% more: together no pixel gives up more than one of another
// sheet's marks (texture.ts, PEAK). A light page is tinted first without
// changing how bright it is, which costs text nothing, and then darkened by
// this much: less, since the faintest ink on a light page has about 2% to
// spare. Black on white has more of both (texture.ts, spare).
const BUDGET = { dark: 0.045, light: 0.018 };
// A white page has no room for a tint, nor for a light between two of them:
// what shows is what this takes, half of what a mark may there.
const ON_WHITE = 0.06;
// The most a light page's tint moves any channel, of 255.
const TINT = 28;
// How much of the way to white a light page is taken between the wash's two
// colours, which costs text nothing. A page that is nearly white has little
// room for a tint, so what shows there is mostly the light between them.
const LIGHT = 0.9;
// A light page's tint is the page's own colour changed, so it covers what is
// under it. Over a wallpaper it is laid this thin, to leave that in sight.
const OVER_WALLPAPER = 0.35;

type Tone = { color: Rgb; alpha: number };

// The other way from texture.ts's `linear`: light back to a channel.
const encoded = (l: number) => (l <= 0.0030353 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055);

// The page's colour moved toward the accent's without getting any darker or
// brighter (the luminance is the page's own, so text on it reads as before),
// as far as TINT and the room in each channel allow. A grey accent has no
// colour to give, and a greyish one little: the page comes back nearly as
// it was.
function tinted(page: Rgb, accent: Rgb): Rgb {
  const from = page.map((v) => linear(v / 255));
  // All but black: no colour to speak of, and nothing to scale it by.
  if (luminance(accent) < 1e-4) return page;
  const scale = luminance(page) / luminance(accent);
  const toward = accent.map((v, c) => linear(v / 255) * scale - from[c]);
  const at = (share: number) => from.map((v, c) => encoded(v + toward[c] * share) * 255) as Rgb;
  // How much colour the accent has, as HSL counts it: half or more is all.
  const max = Math.max(...accent);
  const min = Math.min(...accent);
  const saturation = max === min ? 0 : (max - min) / (max + min > 255 ? 510 - max - min : max + min);
  const most = TINT * Math.min(1, saturation * 2);
  const fits = (share: number) =>
    from.every((v, c) => v + toward[c] * share >= 0 && v + toward[c] * share <= 1) &&
    at(share).every((v, c) => Math.abs(v - page[c]) <= most);
  let low = 0;
  let high = 1;
  for (let i = 0; i < 16; i++) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  return at(low);
}

// The wash where it is strongest, for one of the accent's two colours.
export function washTone({ pageColor, inkColor, light, wallpaper }: Omit<SceneLook, "mode" | "accentFrom" | "accentTo">, accentColor: string): Tone | null {
  const page = themePaint.hexToRgb(pageColor);
  const accent = themePaint.hexToRgb(accentColor);
  if (!page || !accent) return null;
  const more = spare({ pageColor, inkColor });
  const budget = light && more > 1 ? ON_WHITE : BUDGET[light ? "light" : "dark"] * more;
  if (!light) {
    // A lime wash comes out thinner than a violet one, and any wash thinner
    // on a slate page than on a black one, so every theme's text gives up
    // the same little.
    const color = deepened(accent);
    return { color, alpha: reach(page, (alpha) => mix(page, color, alpha), budget) };
  }
  // The page itself, tinted, and then a little of the accent as the scenes
  // paint it on a light page: laid over the page whole, and weighed as it
  // shows through the page-colour wash above it.
  const tint = tinted(page, accent);
  const ink = themePaint.deepenForLight(accentColor).split(",").map(Number) as Rgb;
  const share = reach(page, (a) => mix(page, mix(tint, ink, a), THROUGH_LIGHT_WASH), budget);
  return { color: mix(tint, ink, share), alpha: wallpaper ? OVER_WALLPAPER : 1 };
}

// Where the wash is along its way from the corner (0) to where it ends (1):
// eased, so it has no edge where it starts or stops.
const STOPS = [0, 0.12, 0.26, 0.42, 0.6, 0.8, 1];
const ease = (t: number) => 1 - t * t * (3 - 2 * t);
const tenth = (v: number) => Math.round(v * 10) / 10;
const rgb = (color: Rgb, alpha: number) => `rgb(${color.map(tenth).join(" ")} / ${Math.round(alpha * 1000) / 1000})`;

// Wash — one slow wash of the accent from the top left corner into the
// page. How strong it is comes from the text over it (washTone): on a dark
// page the accent deepened, lifting the page as much as its text can spare,
// turning from the accent's first colour to its second as it thins, and the
// far corner shaded a little, which costs text nothing; on a light page
// (where a tint has little room, and darker than the page costs text the
// most) the page's own colour tinted with the accent's first colour in the
// near corner and its second in the far one, and lightened between them.
// The colours are worked out here rather than in the stylesheet because
// they depend on both the page and the accent, so a visitor's own palette
// reaches the wash when the page hydrates, as their own scene does; the
// site's own is right from the first paint. A gradient this faint and this
// long steps in bands a level of colour apart, plainest on a wide dark
// screen, so a grain a level or two deep lies over it and breaks the steps
// up. Still (`still: true` in SCENES): nothing moves, loads or listens. It
// isn't dimmed by a design's glow, which is for the scenes that shine.
export default function Wash({ looks }: SceneProps) {
  return (
    <div aria-hidden className="scene-root scene-still pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="scene-sheet" style={eitherMode(gradient(looks.dark), gradient(looks.light))} />
      <div className="scene-tile" style={tiled(DITHER, looks, dither)} />
    </div>
  );
}

const dither = ({ light, pageColor }: SceneLook) =>
  light ? relief(true, 0.3, pageColor) : "color-mix(in srgb, var(--fg) 1.4%, transparent)";

function gradient(look: SceneLook): string {
  const from = washTone(look, look.accentFrom);
  const to = washTone(look, look.accentTo);
  // A colour that isn't #rrggbb can't be weighed: a thin wash of the scene's
  // own colours, which the stylesheet knows.
  if (!from || !to) {
    const stops = STOPS.map(
      (t) =>
        `color-mix(in srgb, color-mix(in srgb, var(--scene-to) ${Math.round(t * 100)}%, var(--scene-from)) ${tenth(4 * ease(t))}%, transparent) ${Math.round(t * 85)}%`
    );
    return `linear-gradient(155deg, ${stops.join(", ")})`;
  }
  if (look.light) {
    const middle = mix(themePaint.hexToRgb(look.pageColor)!, [255, 255, 255], LIGHT);
    // The near corner's colour holds a little before it turns, since the
    // site's bar fades over the top of the page; the far one's comes in on
    // the last stretch.
    const near = STOPS.map((t) => `${rgb(mix(middle, from.color, ease(t)), from.alpha)} ${Math.round(6 + t * 44)}%`);
    const far = STOPS.slice(1).map((t) => `${rgb(mix(to.color, middle, ease(t)), to.alpha)} ${Math.round(50 + t * 50)}%`);
    return `linear-gradient(155deg, ${[...near, ...far].join(", ")})`;
  }
  const stops = STOPS.map((t) => {
    const alpha = (from.alpha + (to.alpha - from.alpha) * t) * ease(t);
    return `${rgb(mix(from.color, to.color, t), alpha)} ${Math.round(6 + t * 84)}%`;
  });
  return `linear-gradient(155deg, ${stops.join(", ")}), linear-gradient(155deg, transparent 50%, rgb(0 0 0 / 0.2))`;
}
