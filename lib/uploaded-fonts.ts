// The styles of the fonts an admin uploaded (#825), for the root layout to
// put on every page. A bundled font's are in the build (app/fonts.ts and
// app/globals.css); these are only known as the page is drawn. For each: its
// @font-face, the variable next/font would have given it, and the two classes
// that choose it. Nothing is downloaded until a page sets text in one.
//
// A font with no bold in it has two faces, of the one file. Set as the text,
// the browser thickens it where words are bold, or a card's title would look
// like the line under it. Chosen for the headings or the numbers, which are
// bold all over, it's shown as it's drawn, as the bundled display fonts are:
// the browser's own bold runs a serif's letters together.
//
// Made from the id and the weights alone, each checked again here: they go
// into a stylesheet, and config.yaml can be edited by hand. The name never
// does.
import { DEFAULT_FONT, isUploadedFontId } from "./fonts";
import type { UploadedFontConfig } from "./schema/fonts";
import type { UploadedFont } from "./fonts";
import type { VisitorTheming } from "./theme";

export function uploadedFontUrl(id: string): string {
  return `/api/fonts/${id}`;
}

// The fonts by name, for a page: only for someone who may choose one. What
// this site calls its fonts is nobody else's business, and the styles below
// know them by id.
export function uploadedFontNames(fonts: readonly UploadedFontConfig[], theming: VisitorTheming): UploadedFont[] {
  return theming === "all" ? fonts.map(({ id, name }) => ({ id, name })) : [];
}

const isWeight = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 1000;

export function uploadedFontCss(fonts: readonly UploadedFontConfig[]): string {
  return fonts
    .filter((f) => isUploadedFontId(f.id))
    .map(({ id, weight, weightMax }) => {
      const from = isWeight(weight) ? weight : 400;
      const to = isWeight(weightMax) && weightMax > from ? weightMax : from;
      // From 600 up, a browser has nothing to thicken.
      const drawn = to >= 600 ? id : `${id} drawn`;
      const face = (family: string, weights: string) =>
        `@font-face{font-family:"${family}";src:url("${uploadedFontUrl(id)}") format("woff2");font-weight:${weights};font-style:normal;font-display:swap}`;
      return [
        face(id, to > from ? `${from} ${to}` : `${from}`),
        ...(drawn === id ? [] : [face(drawn, `${from} 1000`)]),
        // A letter it lacks comes from the default font.
        `html{--font-${id}:"${id}",var(--font-${DEFAULT_FONT});--font-${id}-drawn:"${drawn}",var(--font-${DEFAULT_FONT})}`,
        `html.font-${id}{--font-sans:var(--font-${id})}`,
        `html.heading-${id}{--font-heading:var(--font-${id}-drawn)}`,
      ].join("\n");
    })
    .join("\n");
}
