import { isFontId } from "./fonts";
import { ICON_COLOR_IDS, ICON_SHAPE_IDS, ICON_SIZE_IDS } from "./icon-style";
import { isDensity, isDesignId, isMotionLevel, isSceneId, sanitizeSemantic, sanitizeWallpaper } from "./theme";
import { HEADING_CASE_IDS, HEADING_SPACING_IDS, HEADING_WEIGHT_IDS, TEXT_SIZE_IDS } from "./typography";

// What a theme from a code or a file asks for that this version doesn't have
// (#1353, #1270): one made in a later version, or by hand. Reading it
// (sanitizeCustomTheme) puts the standard one in its place, or leaves it out,
// which it did without a word.

// Everything a saved theme is written with, and what older ones were.
const KNOWN = new Set(
  "id name design scene font designLight sceneLight fontLight dark light tune tuneLight sceneFx sceneFxLight headingFont headingFontLight density densityLight typography typographyLight icons iconsLight status statusLight wallpaper wallpaperLight fontNames background foreground accentFrom accentTo".split(" ")
);

type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => typeof v === "object" && v !== null;
const isThere = (v: unknown) => v !== undefined && v !== null;
const oneOf = (ids: readonly string[]) => (v: unknown) => typeof v === "string" && ids.includes(v);

export const listed = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
// The first few of some names, and how many more there are.
export const named = (names: readonly string[], all: number = names.length): string => {
  const shown = names.slice(0, 3).map((n) => `“${n}”`);
  return listed(all > shown.length ? [...shown, `${all - shown.length} more`] : shown);
};

// What isn't here goes by what it's called where it was made, as far as
// that's an id: a code or a file can hold anything, and this is said as ours.
const idOf = (v: unknown): string[] => (typeof v !== "string" || !/^[\w-]+$/.test(v) ? [] : [v.length > 24 ? `${v.slice(0, 24)}…` : v]);
// "a design (“velvet”)", "fonts (“ink” and “quill”)", "a wallpaper".
function inWords(name: string, missing: readonly unknown[]): string {
  const ids = [...new Set(missing.flatMap(idOf))];
  const which = ids.length > 0 ? ` (${named(ids)})` : "";
  return ids.length > 1 ? `${name.replace(/y$/, "ie")}s${which}` : `${/^[aeiou]/.test(name) ? "an" : "a"} ${name}${which}`;
}

// Each part in words, with its values and what makes one good. A part that
// isn't there is no loss: an older version left it out.
export function missingParts(input: unknown): string[] {
  if (!isRaw(input)) return [];
  const both = (key: string) => [input[key], input[`${key}Light`]];
  const inside = (key: string, field: string) => both(key).map((v) => (isRaw(v) ? v[field] : undefined));
  const parts: [name: string, values: unknown[], known: (v: unknown) => boolean][] = [
    ["design", both("design"), isDesignId],
    ["scene", both("scene"), isSceneId],
    ["scene motion", inside("sceneFx", "motion"), isMotionLevel],
    ["wallpaper", both("wallpaper"), (v) => sanitizeWallpaper(v) !== null],
    ["font", [...both("font"), ...both("headingFont"), ...inside("typography", "numberFont")], isFontId],
    ["text size", inside("typography", "textSize"), oneOf(TEXT_SIZE_IDS)],
    ["heading weight", inside("typography", "headingWeight"), oneOf(HEADING_WEIGHT_IDS)],
    ["heading spacing", inside("typography", "headingSpacing"), oneOf(HEADING_SPACING_IDS)],
    ["heading case", inside("typography", "headingCase"), oneOf(HEADING_CASE_IDS)],
    ["density", both("density"), isDensity],
    ["icon color", inside("icons", "color"), oneOf(ICON_COLOR_IDS)],
    ["icon shape", inside("icons", "shape"), oneOf(ICON_SHAPE_IDS)],
    ["icon size", inside("icons", "size"), oneOf(ICON_SIZE_IDS)],
    ["set of status colors", both("status"), (v) => sanitizeSemantic(v) !== null],
  ];
  const newer = Object.keys(input).filter((k) => !KNOWN.has(k) && isThere(input[k]));
  return [...parts.map(([name, values, known]) => ({ name, missing: values.filter((v) => isThere(v) && !known(v)) })), { name: "newer setting", missing: newer }]
    .filter(({ missing }) => missing.length > 0)
    .map(({ name, missing }) => inWords(name, missing));
}

// The uploaded fonts that aren't here (#825), of a theme brought in, or of a
// file's: "a font uploaded where it was made (“Brand Sans”), which isn't
// here, so the standard one shows". By name, for the ones that came with one
// (#1340), so it can be asked for and uploaded here too.
export function goneFonts(fonts: readonly { id: string; name: string }[], themes = 1): string {
  // Several themes can use one, and not all of them have its name.
  const all = new Map<string, string>();
  for (const f of fonts) all.set(f.id, all.get(f.id) || f.name);
  const names = [...all.values()].filter(Boolean);
  const [what, are] = all.size > 1 ? ["fonts", "aren't"] : ["a font", "isn't"];
  return `${what} uploaded where ${themes > 1 ? "they were" : "it was"} made${names.length > 0 ? ` (${named(names, all.size)})` : ""}, which ${are} here, so the standard one shows`;
}
