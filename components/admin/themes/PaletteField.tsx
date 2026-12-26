"use client";

import { useId, useRef, useState } from "react";
import { PaletteSwatch, PaletteTiles } from "@/components/theme-builder/PaletteTiles";
import { OptionCard } from "@/components/theme-builder/OptionCard";
import type { ModeColors } from "@/lib/theme";
import { Hint, fieldLabelClasses } from "../ui";
import { keepOwnColors, useOwnColors, withOwnColors } from "./ownColors";
import { asWorn, paletteWith, sameColors as same } from "./paletteColors";
import { TilesPanel } from "./TilesPanel";
import type { Mode } from "./themeDraft";

// The colors of a site theme from one of the builder's palettes (#937): its
// dark and light looks' at once, saved as every change here is. What they
// replace stays the first of the tiles (ownColors.ts), so trying a few loses
// nothing; for a built-in, that's at least the colors it ships with.
export function PaletteField({
  theme,
  colors,
  shipped,
  solid,
  onPick,
  note,
}: {
  // The theme's key.
  theme: string;
  colors: ModeColors;
  shipped?: ModeColors;
  // The looks whose accent is one color, which a palette leaves so.
  solid: Record<Mode, boolean>;
  onPick: (colors: ModeColors) => void;
  note?: string;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const palette = paletteWith(colors);
  const kept = useOwnColors(theme);
  const isShipped = (c: ModeColors) => !!shipped && same(c, shipped);
  // The theme's own, as last changed by hand and from before that: what's
  // kept, with the ones it wears now among them where they're its own.
  const handmade = !palette && !isShipped(colors);
  const own = handmade ? withOwnColors(kept, colors) : kept;
  // The tiles before the palettes: those, and what a built-in ships with.
  // One that's a palette says which (#1347): Ledger's Pewter was one of 40,
  // with nothing to tell whose it was.
  const firsts = [
    ...(own ? [{ name: "Its own colors", look: own }] : []),
    ...(own?.before ? [{ name: "Its earlier colors", look: own.before }] : []),
  ].filter(({ look }) => !isShipped(look));
  const originals = shipped ? [{ name: "Original colors", look: shipped }] : [];
  const pick = ({ dark, light }: ModeColors) => {
    if (handmade) keepOwnColors(theme, colors);
    onPick({ dark: { ...dark }, light: { ...light } });
  };
  const name = palette?.name ?? (isShipped(colors) ? "Original colors" : own?.before && same(own.before, colors) ? "Its earlier colors" : "Its own colors");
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
        data-field="palette"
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
        <TilesPanel id={`${id}-tiles`} className="mt-1">
          <PaletteTiles
            id={id}
            labelledBy={`${id}-label`}
            selected={(p) => p === palette}
            onPick={(p) => pick(asWorn(p, solid))}
            look={(p) => asWorn(p, solid)}
            // Only the builder turns the scene down under these.
            words={{ contrast: "Black and white, most readable over a Paper & texture scene, or none" }}
            first={
              (firsts.length > 0 || originals.length > 0) && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap gap-2">
                    {[...firsts, ...originals].map(({ name, look }) => (
                      <div key={name} className="grid w-32">
                        <OptionCard onClick={() => pick(look)} selected={same(look, colors)} name={name} desc={paletteWith(look)?.name} title={name}>
                          <PaletteSwatch look={look} />
                        </OptionCard>
                      </div>
                    ))}
                  </div>
                  {firsts.length > 0 && <Hint>Its own are remembered in this browser, as the way back from a palette.</Hint>}
                </div>
              )
            }
          />
        </TilesPanel>
      )}
    </div>
  );
}
