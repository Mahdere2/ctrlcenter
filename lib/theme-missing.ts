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
  "id name design scene font designLight sceneLight fontLight dark light tune tuneLight sceneFx sceneFxLight headingFont headingFontLight density densityLight typography typographyLight icons iconsLight status statusLight wallpaper wallpaperLight background foreground accentFrom accentTo".split(" ")
);

type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => typeof v === "object" && v !== null;
const oneOf = (ids: readonly string[]) => (v: unknown) => typeof v === "string" && ids.includes(v);

// Each part as the words name it, with its values and what makes one good. A
// part that isn't there is no loss: an older version left it out.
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
  const missing = parts.filter(([, values, known]) => values.some((v) => v !== undefined && v !== null && !known(v))).map(([name]) => name);
  return Object.entries(input).some(([k, v]) => !KNOWN.has(k) && v !== undefined && v !== null) ? [...missing, "newer setting"] : missing;
}

export const listed = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
// "a design and an icon shape".
const withArticle = (name: string) => `${/^[aeiou]/.test(name) ? "an" : "a"} ${name}`;
export const missingWords = (parts: readonly string[]): string => listed(parts.map(withArticle));
