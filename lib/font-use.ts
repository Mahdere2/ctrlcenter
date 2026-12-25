// What uses an uploaded font (#825): the site's look and the gallery's
// themes, in words, for the list of them and for the question before one is
// deleted. And how many accounts have it in a look or a theme of theirs
// (#1340), which the server counts: a number, never whose. A signed-out
// visitor's is in their browser, and isn't known here.
import { FONTS, MAX_FONT_NAME, fontsIn, type FontId, type ThemeFonts, type UploadedFont } from "./fonts";

const uses = (f: ThemeFonts | undefined, id: FontId): boolean => !!f && fontsIn(f).includes(id);

export function fontUsers(id: FontId, site: ThemeFonts & { ownType?: ThemeFonts }, themes: readonly (ThemeFonts & { name: string })[], accounts = 0): string[] {
  return [
    // The site's own fonts too (#1289), while its default theme's stand in
    // for them: they come back with a theme that has none.
    ...(uses(site, id) || uses(site.ownType, id) ? ["the site's look"] : []),
    ...themes.filter((t) => uses(t, id)).map((t) => `the ${t.name} theme`),
    ...(accounts > 0 ? [accounts === 1 ? "1 account" : `${accounts} accounts`] : []),
  ];
}

// A name no other font has: this one, or with a number after it.
export function freeFontName(name: string, others: readonly { name: string }[]): string {
  const taken = new Set(others.map((f) => f.name.trim().toLowerCase()));
  if (!taken.has(name.trim().toLowerCase())) return name;
  const base = name.slice(0, MAX_FONT_NAME - 4).trim();
  let n = 2;
  while (taken.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
}

// A name to offer for a font, from its file's: "Inter-VariableFont_wght" is
// Inter, and "source-sans-3-latin-400-normal" Source Sans 3. One that a font
// here has gets a number after it, as it would be refused.
export function nameFromFile(file: string, uploaded: readonly UploadedFont[] = []): string {
  const words = file
    .replace(/\.[^.]*$/, "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/variable-?font/gi, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !/^(wght|wdth|opsz|webfont|regular|normal|latin|ext|[1-9]00)$/i.test(w));
  // "dm" and "pt" are initials, in a file named in small letters.
  const initials = (w: string) => w.length <= 3 && /^[^aeiouy\d]+$/.test(w) && w === w.toLowerCase();
  const name = words.map((w) => (initials(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(" ").slice(0, MAX_FONT_NAME).trim();
  return name && freeFontName(name, [...FONTS, ...uploaded]);
}
