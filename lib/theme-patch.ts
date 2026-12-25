import { applyListPatch, diffList, type ListPatch } from "./list-patch";
import type { ThemeEntryConfig } from "./schema";
import { resolveThemeGallery, type ResolvedThemeEntry } from "./theme";

// The theme gallery saved as what changed (#1346), as the admin's other lists
// are (lib/list-patch.ts). Its entries go by `key`, which a hand-written file
// may leave out, and it needn't mention every built-in, so both ends compare
// and apply over the list written out whole.

// The stored list with every pack in the gallery present (#334): the entries
// as they are, plus a bare reference for each built-in the list didn't
// mention, in the gallery's order — so a move, hide or edit of any pack has
// an entry to land on and the order is written out whole.
export function materialize(gallery: ResolvedThemeEntry[]): (ThemeEntryConfig & { key: string })[] {
  return gallery.map((r) => (r.entry ? { ...r.entry, key: r.key, builtin: r.builtin } : { key: r.key, builtin: r.builtin }));
}

type Row = { id: string; entry: ThemeEntryConfig };
const row = (entry: ThemeEntryConfig & { key: string }): Row => ({ id: entry.key, entry });
const rows = (list: ThemeEntryConfig[]): Row[] => materialize(resolveThemeGallery(list)).map(row);

export function diffGallery(before: ThemeEntryConfig[], after: ThemeEntryConfig[]): ListPatch<ThemeEntryConfig> | null {
  const patch = diffList(rows(before), rows(after));
  if (!patch) return null;
  const { upsert, ...rest } = patch;
  return upsert ? { upsert: upsert.map((r) => r.entry), ...rest } : rest;
}

export function applyGalleryPatch(stored: ThemeEntryConfig[], patch: ListPatch<ThemeEntryConfig & { key: string }>): ThemeEntryConfig[] {
  return applyListPatch(rows(stored), { ...patch, upsert: patch.upsert?.map(row) }).map((r) => r.entry);
}
