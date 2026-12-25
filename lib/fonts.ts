// The fonts a theme can pick from, for its text and for its headings (#823).
// Each is loaded with next/font/local in app/fonts.ts from its Fontsource
// package (#412), and app/font-letters.css makes its CSS variable of it and
// of its file of further letters (#1266); a `font-<id>` class on <html>
// points --font-sans at that variable, and `heading-<id>` points
// --font-heading at it (app/globals.css). "jakarta" is the app's default and
// carries no class (it's the :root token).
//
// To add a font:
//   1. Check its licence at the source, the Fontsource package and the
//      project it comes from: the SIL Open Font License 1.1 or Apache 2.0
//      only (CLAUDE.md, "Third-party licences").
//   2. Install its @fontsource-variable/<name> package (or @fontsource/<name>
//      where there's no variable one) as a devDependency.
//   3. Declare it in app/fonts.ts, which scripts/notices.mjs reads for the
//      notices the image ships.
//   4. Add its `.font-<id>` and `.heading-<id>` rules to app/globals.css.
//   5. Add it here, in its group, and to the site's reference
//      (site/src/content/docs/reference/config.md).
//   6. Run `npm run fonts` (scripts/font-specimens.mjs), which draws its
//      name for the picker, writes its lines of app/font-letters.css, and
//      checks what's said of it here against its files.
// lib/fonts.test.ts fails on a step left out. The inline pre-paint script
// takes FONT_IDS, so it knows a new id with no more said.
//
// An id is kept for good: it's in people's saved themes, config.yaml and
// exported theme files. One this copy doesn't know, from a newer or an older
// one, is read as no choice and the default shows (lib/schema/theme.ts,
// lib/prefs.ts, lib/theme-paint.ts).
//
// An admin can upload fonts of their own beside these (#825): see
// UploadedFont below.
export type BundledFontId =
  | "jakarta"
  | "inter"
  | "poppins"
  | "nunito"
  | "lora"
  | "jetbrains"
  | "outfit"
  | "grotesk"
  | "manrope"
  | "rubik"
  | "playfair"
  | "quicksand"
  | "atkinson"
  | "dmsans"
  | "figtree"
  | "plex"
  | "lexend"
  | "publicsans"
  | "sourcesans"
  | "worksans"
  | "crimson"
  | "garamond"
  | "fraunces"
  | "merriweather"
  | "sourceserif"
  | "comfortaa"
  | "fredoka"
  | "firacode"
  | "plexmono"
  | "sourcecode"
  | "spacemono"
  | "bebas"
  | "dmserif"
  | "orbitron"
  | "oswald"
  | "righteous";

// A font the admin uploaded (#825), by an id made for it: "upload" and eight
// hex digits, which no bundled font's id is. It's a file's name, a CSS
// variable, a class and a word in config.yaml, so it's this shape or it's no
// font. The name someone gave the font is only ever shown, never any of those.
export type UploadedFontId = `upload${string}`;
export const UPLOADED_FONT_ID = /^upload[0-9a-f]{8}$/;

export type FontId = BundledFontId | UploadedFontId;

// What a page is told of one: its styles come from the layout's own
// stylesheet (lib/uploaded-fonts.ts). `missing` is one whose file isn't there,
// or not all of it (#1340).
export type UploadedFont = { id: UploadedFontId; name: string; missing?: true };
export const MAX_FONT_NAME = 60;

// Everywhere a look or a theme names a font, in both its modes.
export type ThemeFonts = {
  font?: FontId;
  fontLight?: FontId;
  headingFont?: FontId;
  headingFontLight?: FontId;
  typography?: { numberFont?: FontId };
  typographyLight?: { numberFont?: FontId };
};
export function fontsIn(t: ThemeFonts): FontId[] {
  return [t.font, t.fontLight, t.headingFont, t.headingFontLight, t.typography?.numberFont, t.typographyLight?.numberFont].filter((f): f is FontId => !!f);
}

// The kinds of face, in the order the picker shows them.
export type FontGroupId = "sans" | "serif" | "rounded" | "mono" | "display";

export const FONT_GROUPS: { id: FontGroupId; name: string; description: string }[] = [
  { id: "sans", name: "Sans", description: "Plain, even faces made for screens" },
  { id: "serif", name: "Serif", description: "Bookish faces, for a page that reads like print" },
  { id: "rounded", name: "Rounded", description: "Soft ends and open shapes" },
  { id: "mono", name: "Mono", description: "Every character the same width, as in a terminal" },
  { id: "display", name: "Display", description: "Loud faces, made for headings" },
];

export type FontDef = {
  id: BundledFontId;
  name: string;
  group: FontGroupId;
  // Its figures can share one width, by themselves or by the font's `tnum`
  // feature, which the `tabular-nums` class turns on: a clock's digits then
  // hold their places as they change. Without, they shift a little.
  tabular: boolean;
  // Drawn in one weight, which stands for every weight (app/fonts.ts): bold
  // text looks like the rest.
  oneWeight?: true;
  // No small letters: they're drawn as capitals.
  capsOnly?: true;
  // It has the letters of Western European languages alone: the ones of
  // Central European languages and Turkish come from another font.
  westernOnly?: true;
  // Which of the letters it should have it doesn't. The site's reference
  // says so of each, and of the ones that are westernOnly.
  lacks?: string;
};

// By group, then by name, as the picker lists them. What's said of each is
// checked against its file by scripts/font-specimens.mjs.
export const FONTS: FontDef[] = [
  { id: "atkinson", name: "Atkinson Hyperlegible Next", group: "sans", tabular: true },
  { id: "dmsans", name: "DM Sans", group: "sans", tabular: false },
  { id: "figtree", name: "Figtree", group: "sans", tabular: true },
  { id: "plex", name: "IBM Plex Sans", group: "sans", tabular: true },
  { id: "inter", name: "Inter", group: "sans", tabular: true },
  { id: "lexend", name: "Lexend", group: "sans", tabular: false },
  { id: "manrope", name: "Manrope", group: "sans", tabular: true },
  { id: "outfit", name: "Outfit", group: "sans", tabular: true },
  { id: "jakarta", name: "Plus Jakarta Sans", group: "sans", tabular: true },
  { id: "poppins", name: "Poppins", group: "sans", tabular: false },
  { id: "publicsans", name: "Public Sans", group: "sans", tabular: true },
  { id: "rubik", name: "Rubik", group: "sans", tabular: true },
  { id: "sourcesans", name: "Source Sans 3", group: "sans", tabular: true },
  { id: "grotesk", name: "Space Grotesk", group: "sans", tabular: true },
  { id: "worksans", name: "Work Sans", group: "sans", tabular: true },
  { id: "crimson", name: "Crimson Pro", group: "serif", tabular: true },
  { id: "garamond", name: "EB Garamond", group: "serif", tabular: true },
  { id: "fraunces", name: "Fraunces", group: "serif", tabular: false },
  { id: "lora", name: "Lora", group: "serif", tabular: true },
  { id: "merriweather", name: "Merriweather", group: "serif", tabular: true },
  { id: "playfair", name: "Playfair Display", group: "serif", tabular: false },
  { id: "sourceserif", name: "Source Serif 4", group: "serif", tabular: true },
  { id: "comfortaa", name: "Comfortaa", group: "rounded", tabular: false },
  { id: "fredoka", name: "Fredoka", group: "rounded", tabular: false, westernOnly: true },
  { id: "nunito", name: "Nunito", group: "rounded", tabular: true },
  { id: "quicksand", name: "Quicksand", group: "rounded", tabular: false },
  { id: "firacode", name: "Fira Code", group: "mono", tabular: true },
  { id: "plexmono", name: "IBM Plex Mono", group: "mono", tabular: true },
  { id: "jetbrains", name: "JetBrains Mono", group: "mono", tabular: true },
  { id: "sourcecode", name: "Source Code Pro", group: "mono", tabular: true },
  { id: "spacemono", name: "Space Mono", group: "mono", tabular: true },
  { id: "bebas", name: "Bebas Neue", group: "display", tabular: true, oneWeight: true, capsOnly: true },
  { id: "dmserif", name: "DM Serif Display", group: "display", tabular: false, oneWeight: true },
  { id: "orbitron", name: "Orbitron", group: "display", tabular: false, westernOnly: true, lacks: "ÐØÞðøþ" },
  { id: "oswald", name: "Oswald", group: "display", tabular: false },
  { id: "righteous", name: "Righteous", group: "display", tabular: false, oneWeight: true, lacks: "ȘșȚț" },
];

export const FONT_IDS = FONTS.map((f) => f.id) as [BundledFontId, ...BundledFontId[]];

export const DEFAULT_FONT: BundledFontId = "jakarta";

export function isUploadedFontId(v: unknown): v is UploadedFontId {
  return typeof v === "string" && UPLOADED_FONT_ID.test(v);
}

// An uploaded font's id is one whether or not the font is still here: a
// theme that names a deleted one keeps it, shows the default, and has it
// back when a backup brings it.
export function isFontId(v: unknown): v is FontId {
  return typeof v === "string" && ((FONT_IDS as string[]).includes(v) || isUploadedFontId(v));
}

export function fontById(id: BundledFontId): FontDef {
  return FONTS.find((f) => f.id === id) ?? FONTS.find((f) => f.id === DEFAULT_FONT)!;
}

// A font's name, given the ones uploaded here.
export function fontName(id: FontId, uploaded: readonly UploadedFont[]): string {
  if (!isUploadedFontId(id)) return fontById(id).name;
  return uploaded.find((f) => f.id === id)?.name ?? "A font that isn't here";
}

// What to say of a font chosen that isn't here any more: deleted, or in a
// theme brought from another CtrlCenter, which names its font and doesn't
// carry it. Or one that is, without its file: a config.yaml carried here
// alone, or a disk that failed.
export function goneFontNote(id: FontId | null | undefined, uploaded: readonly UploadedFont[]): string | null {
  if (!id || !isUploadedFontId(id)) return null;
  const font = uploaded.find((f) => f.id === id);
  if (font) return font.missing ? "This font's file is missing or damaged, so it can't be shown. Choose another." : null;
  return "This font was uploaded and isn't here now, so it can't be shown. Choose another.";
}

// A face made for headings. What an uploaded one is made for isn't known.
export function isDisplayFont(id: FontId): boolean {
  return !isUploadedFontId(id) && fontById(id).group === "display";
}

// Each group with its fonts, in the list's order.
export const FONT_ROWS = FONT_GROUPS.map((g) => ({ ...g, fonts: FONTS.filter((f) => f.group === g.id) }));

// The CSS variable a font id maps to (set by next/font in app/fonts.ts). Text
// set in it makes the browser fetch the face, so use it for a font that's in
// use or just chosen, not to list them all: the picker draws each name from
// components/theme-builder/fontSpecimens.json instead. An uploaded one that's
// been deleted has no variable, and shows the default.
export function fontVar(id: FontId): string {
  return isUploadedFontId(id) ? `var(--font-${id}, var(--font-${DEFAULT_FONT}))` : `var(--font-${id})`;
}

// The same for a font chosen for the headings or the numbers themselves. An
// uploaded one is there as it's drawn, not thickened (lib/uploaded-fonts.ts),
// and one that's been deleted leaves them in the text's.
export function displayFontVar(id: FontId): string {
  return isUploadedFontId(id) ? `var(--font-${id}-drawn, var(--font-sans))` : `var(--font-${id})`;
}

// The heading font, for what's a heading to look at but not an h1 to h3.
export const HEADING_FACE = { fontFamily: "var(--font-heading), system-ui, sans-serif" };

// What's worth knowing of a font set as the text, that its tile can't say: a
// face made for headings, and figures that move as they change. The theme
// builder and the admin's font fields both say it (#823). The figures are
// the text's only while the numbers have no font of their own (#824).
const FIGURES = "figures aren't all one width, so a clock shifts sideways as it ticks";
export function asTextNote(id: FontId, numberFont?: FontId | null): string | null {
  if (isUploadedFontId(id)) return null;
  const f = fontById(id);
  const uneven = !f.tabular && !numberFont;
  if (f.group === "display") {
    const why = f.capsOnly ? "it has capitals only" : f.oneWeight ? "it has one weight, so bold text looks like the rest" : "small text in it is hard to read";
    return `${f.name} is made for headings: ${why}.${uneven ? ` Its ${FIGURES}.` : ""}`;
  }
  return uneven ? `${f.name}'s ${FIGURES}.` : null;
}

// And of one set for the headings (#1371): drawn in one weight, Light and
// Bold look the same, and in capitals alone, no title has a small letter.
export function asHeadingsNote(id: FontId): string | null {
  if (isUploadedFontId(id)) return null;
  const f = fontById(id);
  const has = [f.capsOnly && "capitals only", f.oneWeight && "one weight"].filter(Boolean).join(" and ");
  return has ? `${f.name} has ${has}${f.oneWeight ? ", so titles in it look the same in each Weight" : ""}.` : null;
}

// And of one set for the numbers: the same of its figures, which are what
// a font for the numbers is chosen for.
export function asNumbersNote(id: FontId): string | null {
  if (isUploadedFontId(id)) return null;
  const f = fontById(id);
  return f.tabular ? null : `${f.name}'s ${FIGURES}.`;
}

// Whether a search finds a font: by its name, its kind ("mono", "sans
// serif") or its id, as config.yaml has it. Spaces and hyphens don't count:
// "jet brains" finds JetBrains Mono.
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const KIND_WORDS: Record<FontGroupId, string[]> = {
  sans: ["sans", "sansserif"],
  serif: ["serif"],
  rounded: ["rounded"],
  mono: ["mono", "monospace", "monospaced"],
  display: ["display"],
};
export function fontMatches(font: FontDef, query: string): boolean {
  const q = plain(query);
  // Punctuation alone is in no font's name.
  if (!q) return false;
  return [font.name, font.id].some((s) => plain(s).includes(q)) || KIND_WORDS[font.group].some((w) => w.startsWith(q));
}

// And one of the uploaded: by its name, or all of them by "uploaded".
export function uploadedMatches(font: UploadedFont, query: string): boolean {
  const q = plain(query);
  return !!q && (plain(font.name).includes(q) || "uploaded".startsWith(q));
}
