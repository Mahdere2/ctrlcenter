"use client";

import { useEffect, useState } from "react";
import { isUploadedFontId, type FontId } from "@/lib/fonts";

// Whether a font in use couldn't be downloaded (#1270): the page is left in
// the device's own, under the name of the one chosen, with nothing said.

// The browser's name for the font, which its variable holds first, before
// what stands in for it: --face-<id> (app/fonts.ts), since --font-<id> has
// the file of further letters first, which few pages need (#1266). Null when
// it isn't here: an uploaded one that's been deleted, which goneFontNote says.
function familyOf(font: FontId): string | null {
  const value = getComputedStyle(document.body).getPropertyValue(`--${isUploadedFontId(font) ? "font" : "face"}-${font}`).trim();
  return /^("[^"]+"|'[^']+'|[^,]+)/.exec(value)?.[0] ?? null;
}

export function useFontFailed(font: FontId): boolean {
  const [failed, setFailed] = useState<FontId | null>(null);
  useEffect(() => {
    const family = familyOf(font);
    if (!family || !document.fonts?.load) return;
    let here = true;
    // Asks for nothing more than the page does, which is set in it: one that
    // has come, or is on its way, isn't fetched again.
    document.fonts.load(`1rem ${family}`).then(
      () => here && setFailed((f) => (f === font ? null : f)),
      () => here && setFailed(font)
    );
    return () => {
      here = false;
    };
  }, [font]);
  return failed === font;
}

export function fontFailedNote(font: FontId, name: string): string {
  return `${name} couldn't be ${isUploadedFontId(font) ? "loaded" : "downloaded"}, so your device's own font shows. Load the page again to try once more.`;
}
