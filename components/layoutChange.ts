import { GRID_COLUMNS, type LayoutWidget } from "@/lib/layout";
import type { EditableLayout } from "./useLayoutEditor";

// What an Undo or Redo in the layout editor did, in words for a screen
// reader (#1209): the layout it left set beside the one it made. A move,
// a resize, a card shown or hidden, or a spacing; else, plainly, "the last
// change". Positions count the cards on the live page, as moves are said.
// `onPage` says which cards the live page shows (not hidden, and not empty
// for want of content), as the editor's own counts go.
export function describeChange(
  before: EditableLayout,
  after: EditableLayout,
  labelFor: (w: LayoutWidget) => string,
  onPage: (w: LayoutWidget) => boolean = (w) => !w.hidden
): string {
  if (after.scale !== before.scale) return `scale ${after.scale}%`;
  if (after.gap !== before.gap) return `card gap ${after.gap}px`;
  if (after.topGap !== before.topGap) return `top gap ${after.topGap}px`;
  const was = new Map(before.sections.map((w) => [w.id, w]));
  const live = after.sections.filter(onPage);
  const liveBefore = before.sections.filter(onPage).map((w) => w.id);
  for (const w of after.sections) {
    const old = was.get(w.id);
    if (!old) return `${labelFor(w)} added`;
    if (old.hidden !== w.hidden) return w.hidden ? `${labelFor(w)} hidden` : `${labelFor(w)} shown`;
    if (old.span !== w.span) return `${labelFor(w)} width ${w.span} of ${GRID_COLUMNS} columns`;
    if (old.height !== w.height) return w.height === undefined ? `${labelFor(w)} height automatic` : `${labelFor(w)} height ${w.height} pixels`;
  }
  const now = after.sections.map((w) => w.id);
  for (const w of before.sections) if (!now.includes(w.id)) return `${labelFor(w)} removed`;
  const moved = live.flatMap((w, i) => (liveBefore.includes(w.id) && liveBefore.indexOf(w.id) !== i ? [{ w, i, d: Math.abs(liveBefore.indexOf(w.id) - i) }] : []));
  // Two that changed places can't say which was moved; otherwise the one
  // that went furthest is.
  if (moved.length === 2 && moved[0].d === moved[1].d) return `${labelFor(moved[0].w)} and ${labelFor(moved[1].w)} swapped`;
  if (moved.length > 0) {
    const { w, i } = moved.reduce((best, m) => (m.d > best.d ? m : best));
    return `${labelFor(w)} at position ${i + 1} of ${live.length}`;
  }
  return "the last change";
}
