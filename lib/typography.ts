// Type settings (#824): how a theme's type is set, beyond which fonts it's
// in. The text's size, apart from the admin's UI scale, which sizes
// everything; the headings' weight, letter spacing and case; and a font for
// the numbers. Chosen per mode with the fonts, saved with a theme, and a
// site theme or the site's default may carry them.
//
// One object per mode, holding only what isn't standard: `{}` is type as the
// app is drawn, so a look from before these existed reads as it always did.
// The resolver paints them (lib/theme-paint.ts computePaint) as the tokens
// app/globals.css reads.
import { isFontId, type FontId } from "./fonts";

// The text's size: a factor on Tailwind's `--text-*` sizes. Paddings, gaps
// and icons keep theirs, as text keeps its size when the density changes.
export type TextSize = "small" | "standard" | "large";

export const TEXT_SIZES: { id: TextSize; name: string; factor: number; description: string }[] = [
  { id: "small", name: "Small", factor: 0.9, description: "More on the screen" },
  { id: "standard", name: "Standard", factor: 1, description: "As designed" },
  { id: "large", name: "Large", factor: 1.15, description: "Easier to read from further off" },
];

// The headings' weight: titles, section names and labels. "standard" leaves
// each at the weight it's drawn in, semibold for the most part, so it
// stands between regular and bold; the others set them all to one. A font
// with fewer weights shows its nearest.
export type HeadingWeight = "standard" | "light" | "regular" | "bold";

export const HEADING_WEIGHTS: { id: HeadingWeight; name: string; weight: number | null }[] = [
  { id: "light", name: "Light", weight: 300 },
  { id: "regular", name: "Regular", weight: 400 },
  { id: "standard", name: "Standard", weight: null },
  { id: "bold", name: "Bold", weight: 700 },
];

// Their letter spacing: added to what each is drawn with, in ems, so a
// label's wide tracking stays wider than a title's.
export type HeadingSpacing = "tight" | "standard" | "wide";

export const HEADING_SPACINGS: { id: HeadingSpacing; name: string; em: number }[] = [
  { id: "tight", name: "Tight", em: -0.025 },
  { id: "standard", name: "Standard", em: 0 },
  { id: "wide", name: "Wide", em: 0.05 },
];

// The case of section labels ("FAVORITES", "MEDIA"): capitals as they've
// always been, as written, or small capitals.
export type HeadingCase = "uppercase" | "normal" | "smallcaps";

export const HEADING_CASES: { id: HeadingCase; name: string }[] = [
  { id: "uppercase", name: "Capitals" },
  { id: "normal", name: "As written" },
  { id: "smallcaps", name: "Small caps" },
];

export const TEXT_SIZE_IDS = TEXT_SIZES.map((x) => x.id) as [TextSize, ...TextSize[]];
export const HEADING_WEIGHT_IDS = HEADING_WEIGHTS.map((x) => x.id) as [HeadingWeight, ...HeadingWeight[]];
export const HEADING_SPACING_IDS = HEADING_SPACINGS.map((x) => x.id) as [HeadingSpacing, ...HeadingSpacing[]];
export const HEADING_CASE_IDS = HEADING_CASES.map((x) => x.id) as [HeadingCase, ...HeadingCase[]];

// A mode's type settings. A part left out is standard: the text at its
// size, headings as drawn, labels in capitals, numbers in the text's font.
export type Typography = {
  textSize?: TextSize;
  headingWeight?: HeadingWeight;
  headingSpacing?: HeadingSpacing;
  headingCase?: HeadingCase;
  // The font the numbers are in (the clock, stats, counts), with figures
  // of one width; absent, the text's own.
  numberFont?: FontId;
};

export const TYPOGRAPHY_KEYS = ["textSize", "headingWeight", "headingSpacing", "headingCase", "numberFont"] as const;

const isOneOf = <T extends string>(ids: readonly T[], v: unknown): v is T => typeof v === "string" && (ids as readonly string[]).includes(v);

// Just what isn't standard, in one order: settings that store alike are
// alike. Anything this copy doesn't know (a size from a newer one, a font
// since retired) is left out, and that part is standard.
export function normalizeTypography(input: unknown): Typography {
  const raw = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const out: Typography = {};
  if (isOneOf(TEXT_SIZE_IDS, raw.textSize) && raw.textSize !== "standard") out.textSize = raw.textSize;
  if (isOneOf(HEADING_WEIGHT_IDS, raw.headingWeight) && raw.headingWeight !== "standard") out.headingWeight = raw.headingWeight;
  if (isOneOf(HEADING_SPACING_IDS, raw.headingSpacing) && raw.headingSpacing !== "standard") out.headingSpacing = raw.headingSpacing;
  if (isOneOf(HEADING_CASE_IDS, raw.headingCase) && raw.headingCase !== "uppercase") out.headingCase = raw.headingCase;
  if (isFontId(raw.numberFont)) out.numberFont = raw.numberFont;
  return out;
}

export function isDefaultTypography(t: Typography | null | undefined): boolean {
  return !t || Object.keys(normalizeTypography(t)).length === 0;
}

// Validate stored or imported type settings: the parts that aren't
// standard, or null when none is.
export function sanitizeTypography(input: unknown): Typography | null {
  const t = normalizeTypography(input);
  return Object.keys(t).length > 0 ? t : null;
}

export function typographyEqual(a: Typography | null | undefined, b: Typography | null | undefined): boolean {
  const x = normalizeTypography(a);
  const y = normalizeTypography(b);
  return TYPOGRAPHY_KEYS.every((k) => x[k] === y[k]);
}

// A mode's settings with one part changed, or null when that leaves them
// all standard.
export function withTypography(t: Typography | null | undefined, patch: Typography): Typography | null {
  return sanitizeTypography({ ...normalizeTypography(t), ...patch });
}

// What a look's type settings are, in a few words, for naming it: "Large
// text · Small caps · Numbers in JetBrains Mono". Empty when all standard.
export function typographySummary(t: Typography | null | undefined, fontName: (id: FontId) => string): string[] {
  const s = normalizeTypography(t);
  const out: string[] = [];
  if (s.textSize) out.push(`${TEXT_SIZES.find((x) => x.id === s.textSize)!.name} text`);
  if (s.headingWeight) out.push(`${HEADING_WEIGHTS.find((x) => x.id === s.headingWeight)!.name} headings`);
  if (s.headingSpacing) out.push(`${HEADING_SPACINGS.find((x) => x.id === s.headingSpacing)!.name} headings`);
  if (s.headingCase) out.push(s.headingCase === "smallcaps" ? "Small caps" : "Labels as written");
  if (s.numberFont) out.push(`Numbers in ${fontName(s.numberFont)}`);
  return out;
}
