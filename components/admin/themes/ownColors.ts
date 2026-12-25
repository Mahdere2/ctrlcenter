import { useMemo, useSyncExternalStore } from "react";
import { sanitizeModeColors } from "@/lib/prefs";
import type { ModeColors } from "@/lib/theme";
import { sameColors } from "./paletteColors";

// The colors each site theme had before a palette, or as last changed by
// hand, by its key ("new" for one not added yet): a palette saves as it's
// picked, so they're all there is to go back to (#937). This browser's, and
// so there when the page is opened again. Behind them, the ones from before
// those (#1347): one color changed over a palette makes a look of its own,
// which took the place of the theme's.
const KEY = "ctrlcenter:theme-own-colors";

// What the browser wouldn't store (full, or refused): kept while the page is
// open.
let unstored: string | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function all(): Record<string, unknown> {
  try {
    const kept: unknown = JSON.parse(unstored ?? window.localStorage.getItem(KEY) ?? "null");
    return kept && typeof kept === "object" ? { ...kept } : {};
  } catch {
    return {};
  }
}

function store(kept: Record<string, unknown>) {
  const value = JSON.stringify(kept);
  try {
    if (Object.keys(kept).length > 0) window.localStorage.setItem(KEY, value);
    else window.localStorage.removeItem(KEY);
    unstored = null;
  } catch {
    unstored = value;
  }
  for (const listener of listeners) listener();
}

export type OwnColors = ModeColors & { before?: ModeColors };

function readOf(kept: unknown): OwnColors | undefined {
  const colors = sanitizeModeColors(kept);
  if (!colors) return undefined;
  const before = sanitizeModeColors((kept as { before?: unknown }).before);
  return before ? { ...colors, before } : colors;
}

// What's kept once `colors`, changed by hand, are given up for others: they
// lead, and the ones they'd replace stay behind them. Of three, the first
// and the last: the look from before any palette, and the latest.
export function withOwnColors(kept: OwnColors | undefined, { dark, light }: ModeColors): OwnColors {
  const colors = { dark, light };
  if (!kept || sameColors(kept, colors)) return kept ?? colors;
  const before = kept.before ?? { dark: kept.dark, light: kept.light };
  return sameColors(before, colors) ? kept : { ...colors, before };
}

export function useOwnColors(theme: string): OwnColors | undefined {
  const kept = useSyncExternalStore(subscribe, () => JSON.stringify(all()[theme] ?? null), () => "null");
  return useMemo(() => readOf(JSON.parse(kept)), [kept]);
}

export const keepOwnColors = (theme: string, colors: ModeColors) => store({ ...all(), [theme]: withOwnColors(readOf(all()[theme]), colors) });

export function dropOwnColors(theme: string) {
  const { [theme]: gone, ...rest } = all();
  if (gone !== undefined) store(rest);
}

// For a copy of a theme, or one just added, which gets a key of its own.
// `shipped`: what a built-in came with, where the copy isn't in it, as a copy
// has no original to go back to (#1347).
export function copyOwnColors(from: string, to: string, shipped?: ModeColors) {
  const colors = readOf(all()[from]);
  const back = shipped && { dark: shipped.dark, light: shipped.light };
  const kept = colors && back && !colors.before && !sameColors(colors, back) ? { ...colors, before: back } : (colors ?? back);
  if (kept) store({ ...all(), [to]: kept });
}
