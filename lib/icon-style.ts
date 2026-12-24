// Icon styles (#832): how a theme draws the icons of apps, bookmarks and
// integrations. Their colors (as they come, or in two tones of the text's
// color or the accent), the shape behind them, and their size.
//
// One set for light and dark: the tones are worked out from each mode's own
// colors (app/globals.css, components/IconTones.tsx). It's an object holding
// only what isn't as the app draws them, so `{}` is icons as they were
// before these existed. The resolver paints it on <html>
// (lib/theme-paint.ts computePaint).

export type IconColor = "original" | "mono" | "accent";

export const ICON_COLORS: { id: IconColor; name: string; description: string }[] = [
  { id: "original", name: "Original", description: "Each icon in its own colors" },
  { id: "mono", name: "Mono", description: "In two tones of the text's color, light on dark and dark on light" },
  { id: "accent", name: "Accent", description: "In two tones of the theme's accent" },
];

// The shape behind an icon. Left out, it's as the app draws each place: a
// soft gray tile on an app's card and in search, nothing behind a bookmark's.
// "none" takes the tile away too, and the rest put one in the accent behind
// every icon.
export type IconShape = "none" | "circle" | "rounded" | "squircle";

export const ICON_SHAPES: { id: IconShape; name: string; description: string }[] = [
  { id: "none", name: "None", description: "Nothing behind any icon, which is drawn larger on an app's card" },
  { id: "circle", name: "Circle", description: "A circle in the accent behind every icon" },
  { id: "rounded", name: "Rounded", description: "A rounded square in the accent behind every icon" },
  { id: "squircle", name: "Squircle", description: "Between a circle and a square, in the accent, behind every icon" },
];

export type IconSize = "small" | "standard" | "large";

export const ICON_SIZES: { id: IconSize; name: string; factor: number }[] = [
  { id: "small", name: "Small", factor: 0.8 },
  { id: "standard", name: "Standard", factor: 1 },
  { id: "large", name: "Large", factor: 1.25 },
];

export const ICON_COLOR_IDS = ICON_COLORS.map((x) => x.id) as [IconColor, ...IconColor[]];
export const ICON_SHAPE_IDS = ICON_SHAPES.map((x) => x.id) as [IconShape, ...IconShape[]];
export const ICON_SIZE_IDS = ICON_SIZES.map((x) => x.id) as [IconSize, ...IconSize[]];

export type IconStyle = { color?: IconColor; shape?: IconShape; size?: IconSize };

export const ICON_STYLE_KEYS = ["color", "shape", "size"] as const;

const isOneOf = <T extends string>(ids: readonly T[], v: unknown): v is T => typeof v === "string" && (ids as readonly string[]).includes(v);

// Just the parts that aren't as the app draws them, so two that come to the
// same compare alike. Anything this copy doesn't know is left out.
export function normalizeIcons(input: unknown): IconStyle {
  const raw = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const out: IconStyle = {};
  if (isOneOf(ICON_COLOR_IDS, raw.color) && raw.color !== "original") out.color = raw.color;
  if (isOneOf(ICON_SHAPE_IDS, raw.shape)) out.shape = raw.shape;
  if (isOneOf(ICON_SIZE_IDS, raw.size) && raw.size !== "standard") out.size = raw.size;
  return out;
}

// Validate a stored or imported set: the parts that aren't as the app draws
// them, or null when none is.
export function sanitizeIcons(input: unknown): IconStyle | null {
  const s = normalizeIcons(input);
  return Object.keys(s).length > 0 ? s : null;
}

export function iconsEqual(a: IconStyle | null | undefined, b: IconStyle | null | undefined): boolean {
  const x = normalizeIcons(a);
  const y = normalizeIcons(b);
  return ICON_STYLE_KEYS.every((k) => x[k] === y[k]);
}

// A set with one part changed, or null when that leaves nothing changed.
export function withIcons(s: IconStyle | null | undefined, patch: IconStyle): IconStyle | null {
  return sanitizeIcons({ ...normalizeIcons(s), ...patch });
}

// A set in a few words, for naming a look by it: "Mono icons · In a circle ·
// Large icons". Empty when they're as the app draws them.
export function iconsSummary(s: IconStyle | null | undefined): string[] {
  const { color, shape, size } = normalizeIcons(s);
  const out: string[] = [];
  if (color) out.push(`${ICON_COLORS.find((x) => x.id === color)!.name} icons`);
  if (shape) out.push({ none: "Nothing behind them", circle: "In a circle", rounded: "In a rounded square", squircle: "In a squircle" }[shape]);
  if (size) out.push(`${ICON_SIZES.find((x) => x.id === size)!.name} icons`);
  return out;
}
