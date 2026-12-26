"use client";

import { useState } from "react";
import { ChipGroup } from "@/components/ChipGroup";
import type { ColorSet, ModeColors } from "@/lib/theme";
import { paletteWith, solidIn } from "./paletteColors";
import type { Mode } from "./themeDraft";

// A site theme's accent as one color or two, as the theme builder has it
// (#1347): Solid is two equal ends, so it's read off the colors, unless
// Gradient was asked for on those very two and the second is still to be
// picked.
const accentOf = (mode: Mode, cs: ColorSet) => `${mode} ${cs.accentFrom} ${cs.accentTo}`.toLowerCase();

export function useAccentStyle() {
  const [asGradient, setAsGradient] = useState<string | null>(null);
  // The second color Solid took away, by the first: what's changed here is
  // saved at once, so Gradient has it back.
  const [ends, setEnds] = useState<Record<string, string>>({});
  const asked = (colors: ModeColors, mode: Mode) => asGradient === accentOf(mode, colors[mode]);
  const isSolid = (colors: ModeColors, mode: Mode) => colors[mode].accentFrom.toLowerCase() === colors[mode].accentTo.toLowerCase() && !asked(colors, mode);
  return {
    isSolid,
    // The looks a palette goes on in one color: a palette with one accent of
    // its own says nothing of the ones picked after it.
    chosen: (colors: ModeColors): Record<Mode, boolean> => ({
      dark: solidIn(colors, "dark") && !asked(colors, "dark"),
      light: solidIn(colors, "light") && !asked(colors, "light"),
    }),
    // A look's colors with its accent in one color, or in two again: with the
    // second it had, or its palette's, or the one a built-in ships with.
    choose(colors: ModeColors, mode: Mode, one: boolean, shipped?: ModeColors): ColorSet {
      const cs = colors[mode];
      const from = `${mode} ${cs.accentFrom}`.toLowerCase();
      if (one) {
        setAsGradient(null);
        if (cs.accentFrom !== cs.accentTo) setEnds({ ...ends, [from]: cs.accentTo });
        return { ...cs, accentTo: cs.accentFrom };
      }
      const theirs = [paletteWith(colors), shipped].find((c) => c?.[mode].accentFrom.toLowerCase() === cs.accentFrom.toLowerCase());
      const next = { ...cs, accentTo: ends[from] ?? theirs?.[mode].accentTo ?? cs.accentTo };
      setAsGradient(accentOf(mode, next));
      return next;
    },
    // One color changed: Solid's is both ends. Two that meet while one is
    // being picked are still two.
    colored(colors: ModeColors, mode: Mode, key: keyof ColorSet, value: string): ColorSet {
      if (key !== "accentFrom" && key !== "accentTo") return { ...colors[mode], [key]: value };
      if (isSolid(colors, mode)) {
        // The second color it had goes with it (#1371): kept by the first
        // alone, one change of that left Gradient with the same color twice.
        const end = ends[`${mode} ${colors[mode].accentFrom}`.toLowerCase()];
        if (end) setEnds({ ...ends, [`${mode} ${value}`.toLowerCase()]: end });
        return { ...colors[mode], accentFrom: value, accentTo: value };
      }
      const next = { ...colors[mode], [key]: value };
      setAsGradient(accentOf(mode, next));
      return next;
    },
  };
}

export function AccentStyle({ solid, onChange }: { solid: boolean; onChange: (solid: boolean) => void }) {
  return (
    <span className="flex items-center gap-2 text-xs text-ink-60">
      Accent
      <ChipGroup
        label="Accent style"
        fit
        options={[
          { value: "gradient", label: "Gradient" },
          { value: "solid", label: "Solid" },
        ]}
        value={solid ? "solid" : "gradient"}
        onChange={(v) => onChange(v === "solid")}
      />
    </span>
  );
}
