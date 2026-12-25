import { BASE_THEMES, colorSetsEqual, type ColorSet, type ModeColors, type Palette } from "@/lib/theme";
import type { Mode } from "./themeDraft";

// A site theme's colors against the builder's palettes (#937), and its accent
// as one color (Solid) or two (Gradient), as the builder has it (#1347).
// Plain functions, tested without a browser.

const MODES = ["dark", "light"] as const;

export const sameColors = (a: ModeColors, b: ModeColors) => MODES.every((m) => colorSetsEqual(a[m], b[m]));

const oneAccent = (cs: ColorSet): boolean => cs.accentFrom.toLowerCase() === cs.accentTo.toLowerCase();
const inOne = (cs: ColorSet): ColorSet => ({ ...cs, accentTo: cs.accentFrom });
const wears = (cs: ColorSet, p: ColorSet) => colorSetsEqual(cs, p) || colorSetsEqual(cs, inOne(p));

// The palette a theme's colors are: as it comes, or with the first of its
// accents alone in a look whose accent is Solid.
export const paletteWith = (colors: ModeColors): Palette | undefined => BASE_THEMES.find((p) => MODES.every((m) => wears(colors[m], p[m])));

// Whether a look's accent is one color by choice. A palette with one accent
// of its own says nothing of that.
export function solidIn(colors: ModeColors, mode: Mode): boolean {
  const own = paletteWith(colors)?.[mode];
  return oneAccent(colors[mode]) && !(own && oneAccent(own));
}

// A palette as it goes on: of its first accent alone in a look whose accent
// is Solid. Two equal ones set by hand came back as a gradient with the next
// palette.
export function asWorn(p: ModeColors, solid: Record<Mode, boolean>): ModeColors {
  const side = (m: Mode): ColorSet => (solid[m] ? inOne(p[m]) : { ...p[m] });
  return { dark: side("dark"), light: side("light") };
}
