import { useMemo, useSyncExternalStore } from "react";
import { sanitizeModeColors } from "@/lib/prefs";
import type { ModeColors } from "@/lib/theme";

// The colors each site theme had before a palette, or as last changed by
// hand, by its key ("new" for one not added yet): a palette saves as it's
// picked, so they're all there is to go back to (#937). This browser's, and
// so there when the page is opened again.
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

const readOf = (colors: unknown): ModeColors | undefined => sanitizeModeColors(colors) ?? undefined;

export function useOwnColors(theme: string): ModeColors | undefined {
  const kept = useSyncExternalStore(subscribe, () => JSON.stringify(all()[theme] ?? null), () => "null");
  return useMemo(() => readOf(JSON.parse(kept)), [kept]);
}

export const keepOwnColors = (theme: string, { dark, light }: ModeColors) => store({ ...all(), [theme]: { dark, light } });

export function dropOwnColors(theme: string) {
  const { [theme]: gone, ...rest } = all();
  if (gone !== undefined) store(rest);
}

// For a copy of a theme, or one just added, which gets a key of its own.
export function copyOwnColors(from: string, to: string) {
  const colors = readOf(all()[from]);
  if (colors) keepOwnColors(to, colors);
}
