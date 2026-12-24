"use client";

import { useId, useRef, useState } from "react";
import { PaletteSwatch, PaletteTiles } from "@/components/theme-builder/PaletteTiles";
import { OptionCard } from "@/components/theme-builder/OptionCard";
import { BASE_THEMES, colorSetsEqual, type ModeColors } from "@/lib/theme";
import { Hint, fieldLabelClasses } from "../ui";
import { keepOwnColors, useOwnColors } from "./ownColors";

const same = (a: ModeColors, b: ModeColors) => colorSetsEqual(a.dark, b.dark) && colorSetsEqual(a.light, b.light);
export const paletteWith = (colors: ModeColors) => BASE_THEMES.find((p) => same(p, colors));

// The colors of a site theme from one of the builder's palettes (#937): its
// dark and light looks' at once, saved as every change here is. What they
// replace stays the first of the tiles (ownColors.ts), so trying a few loses
// nothing; for a built-in, that's at least the colors it ships with.
export function PaletteField({
  theme,
  colors,
  shipped,
  onPick,
  note,
}: {
  // The theme's key.
  theme: string;
  colors: ModeColors;
  shipped?: ModeColors;
  onPick: (colors: ModeColors) => void;
  note?: string;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const palette = paletteWith(colors);
  const kept = useOwnColors(theme);
  // The tiles before the palettes: the theme's own, as last changed by hand,
  // and what a built-in ships with, unless that's a palette, or the same.
  const isShipped = (c: ModeColors) => !!shipped && same(c, shipped);
  const own = palette || isShipped(colors) ? kept : colors;
  const firsts = [
    ...(own && !isShipped(own) ? [{ name: "Its own colors", look: own }] : []),
    ...(shipped ? [{ name: "Original colors", look: shipped }] : []),
  ].filter(({ look }) => !paletteWith(look));
  const pick = ({ dark, light }: ModeColors) => {
    if (!palette && !isShipped(colors)) keepOwnColors(theme, colors);
    onPick({ dark: { ...dark }, light: { ...light } });
  };
  const name = palette?.name ?? (isShipped(colors) ? "Original colors" : "Its own colors");
  return (
    <div
      className="flex flex-col gap-1.5 text-sm"
      onKeyDown={(e) => {
        // The tiles close first, and the editor with the next press.
        if (e.key !== "Escape" || !open || e.defaultPrevented) return;
        e.preventDefault();
        setOpen(false);
        button.current?.focus();
      }}
    >
      <span id={`${id}-label`} className={fieldLabelClasses}>
        Palette
      </span>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-tiles`}
        onClick={() => setOpen(!open)}
        className="accent-focus flex min-h-11 w-full items-center gap-3 rounded-lg border border-fg/10 bg-fg/5 px-3 py-1.5 text-left text-fg transition-colors outline-none hover:border-fg/25"
      >
        <span className="w-16 shrink-0">
          <PaletteSwatch look={colors} />
        </span>
        {/* Its name by its words: put together from the label and this one, it
            left out the swatch's letters, which are on show. */}
        <span className="min-w-0 flex-1 truncate">
          <span className="sr-only">Palette</span> {name}
        </span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 text-fg/50 transition-transform ${open ? "rotate-180" : ""}`}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <Hint>
        Sets the colors of both looks, dark and light. Change any of them below.{note && ` ${note}`}
      </Hint>
      {open && (
        <div id={`${id}-tiles`} className="mt-1 rounded-lg border border-fg/10 p-3">
          <PaletteTiles
            id={id}
            labelledBy={`${id}-label`}
            selected={(p) => p === palette}
            onPick={pick}
            // Only the builder turns the scene down under these.
            words={{ contrast: "Black and white, most readable over a Paper & texture scene, or none" }}
            first={
              firsts.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {firsts.map(({ name, look }) => (
                    <div key={name} className="grid w-32">
                      <OptionCard onClick={() => pick(look)} selected={same(look, colors)} name={name} title={name}>
                        <PaletteSwatch look={look} />
                      </OptionCard>
                    </div>
                  ))}
                </div>
              )
            }
          />
        </div>
      )}
    </div>
  );
}
