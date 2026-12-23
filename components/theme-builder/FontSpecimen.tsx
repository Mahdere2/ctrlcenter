"use client";

import { useSyncExternalStore } from "react";
import type { FontId } from "@/lib/fonts";

// A font's name and a short sample in its own face, as a picture (#823).
// Set as text, the 36 tiles of the picker would have the browser fetch 36
// font files the moment it opens, about a megabyte. Their outlines are drawn
// ahead of time instead (scripts/font-specimens.mjs), and fetched once, when
// a picker first shows: under 50 KB compressed for them all. A face itself is
// downloaded when it's picked, as for any page that uses it.

// A line of text as drawn: its width in the file's units, and its outline.
type Line = [width: number, path: string];
type Specimens = {
  // Units to the em.
  em: number;
  // How far the tallest and the deepest of them reach from the baseline.
  top: number;
  bottom: number;
  // The text every sample is.
  sample: string;
  // A name is one line, or two when one would be too wide for a tile.
  fonts: Record<string, { name: Line[]; sample: Line }>;
};

let specimens: Specimens | null = null;
let asked = false;
const waiting = new Set<() => void>();

// Fetched when the first picker shows, in a chunk of its own, so no page
// carries it for someone who never opens one. A failed fetch is tried again
// by the next picker to show; until then each tile says its name in words.
function subscribe(changed: () => void) {
  waiting.add(changed);
  if (!asked) {
    asked = true;
    import("./fontSpecimens.json").then(
      (file) => {
        specimens = file.default as unknown as Specimens;
        for (const w of waiting) w();
      },
      () => {
        asked = false;
      }
    );
  }
  return () => {
    waiting.delete(changed);
  };
}

export function useFontSpecimens(): Specimens | null {
  return useSyncExternalStore(
    subscribe,
    () => specimens,
    () => null
  );
}

// A specimen, the size of the text around it: an em of the picture is an em
// of the font size. A line wider than its box is drawn smaller rather than
// cut, so a long name is still whole. Every line is the same height and
// sits on the same baseline, whichever font drew it.
export function FontSpecimen({
  specimens: s,
  font,
  line,
  className = "",
}: {
  specimens: Specimens;
  font: FontId;
  line: "name" | "sample";
  className?: string;
}) {
  const of = s.fonts[font];
  if (!of) return null;
  const height = s.top + s.bottom;
  return (line === "name" ? of.name : [of.sample]).map(([width, path], i) => (
    <svg
      key={i}
      aria-hidden
      viewBox={`0 ${-s.top} ${width} ${height}`}
      preserveAspectRatio="xMinYMid meet"
      fill="currentColor"
      className={`block max-w-full ${className}`}
      style={{ width: `${width / s.em}em`, height: `${height / s.em}em` }}
    >
      <path d={path} />
    </svg>
  ));
}
