"use client";

import type { FontId } from "@/lib/fonts";
import type { CustomTheme } from "@/lib/prefs";
import { packFont, packHeadingFont, packTypography, type ThemePack } from "@/lib/theme";
import type { Typography } from "@/lib/typography";
import { useLookPrefs } from "../PrefsProvider";
import type { Mode } from "../prefs/themeApply";

// The type a look is worn in: its text's font, its headings' (none is the
// text's) and its type settings (#824).
export type WornType = { text: FontId; heading: FontId | null; typography: Typography | null };

// The type a site theme is worn in, for one mode, light mode's own where it
// has it (#1265). What the theme leaves out is the site's own (#1289), as
// when it's put on, not what the person looking at it chose. `fresh` is for a
// theme that becomes the site's own, clearing its heading font and type
// settings, as the first run's pick does.
export function useWornType(fresh = false): (pack: ThemePack, mode: Mode) => WornType {
  const { ownFontFor, ownHeadingFontFor, ownTypographyFor } = useLookPrefs();
  return (pack, mode) => {
    const dark = mode === "dark";
    return {
      text: packFont(pack, dark) ?? ownFontFor(mode),
      heading: packHeadingFont(pack, dark) ?? (fresh ? null : ownHeadingFontFor(mode)),
      typography: packTypography(pack, dark) ?? (fresh ? null : ownTypographyFor(mode)),
    };
  };
}

// The one a theme someone saved is worn in: it carries its own whole.
export const savedType = (t: CustomTheme, mode: Mode): WornType =>
  mode === "dark"
    ? { text: t.font, heading: t.headingFont ?? null, typography: t.typography ?? null }
    : { text: t.fontLight, heading: t.headingFontLight ?? null, typography: t.typographyLight ?? null };
