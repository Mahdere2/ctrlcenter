// The layout editor's Undo, Redo and Revert across a look at the board as a
// visitor (#1206): that's a page of its own, and coming back opened a new
// editor, with nothing to undo and Revert going back only as far as the
// look. Kept in the tab as the editor is left for it, and taken up when that
// board's editor next opens on the very layout it was left with; after a
// change made anywhere else, it's let go.
import { toSections } from "@/lib/layout";
import type { Device, EditableLayout } from "./useLayoutEditor";

export type EditorSession = {
  // What Revert goes back to.
  entry: EditableLayout;
  undo: EditableLayout[];
  redo: EditableLayout[];
  selected: string | null;
  scroll: number;
  // Which screen was being arranged (#828).
  device?: Device;
};

const KEY = "ctrlcenter:editor-session";

// A layout as text, whichever order its values are listed in: the page
// builds a row's from what's stored, the editor in the order they were set.
function sameAs({ sections, phone, scale, gap, topGap }: EditableLayout): string {
  return JSON.stringify([toSections(sections), phone ?? null, scale, gap, topGap], (_key, value: unknown) =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value
  );
}

export function keepEditorSession(board: string, layout: EditableLayout, session: EditorSession): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ board, left: sameAs(layout), session }));
  } catch {
    // No storage, or no room in it: coming back starts afresh.
    dropEditorSession();
  }
}

export function dropEditorSession(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {}
}

export function takeEditorSession(board: string, layout: EditableLayout): EditorSession | null {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null") as { board: string; left: string; session: EditorSession } | null;
    dropEditorSession();
    return kept && kept.board === board && kept.left === sameAs(layout) ? kept.session : null;
  } catch {
    return null;
  }
}
