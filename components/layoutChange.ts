import { GRID_COLUMNS, phoneWidgets, type LayoutWidget } from "@/lib/layout";
import { flowOf } from "@/lib/areas";
import { sameValue } from "@/lib/same-value";
import type { EditableLayout } from "./useLayoutEditor";

// What an Undo or Redo in the layout editor did, in words for a screen
// reader (#1209): the layout it left set beside the one it made. A move,
// a resize, a card shown or hidden, or a spacing; else, plainly, "the last
// change". It's what the layout now is, which it was before: "Undid: Media
// hidden", after Show, read as the opposite of what had been done. Positions
// count the cards on the live page, as moves are said. `onPage` says which
// cards the live page shows (not hidden, and not empty for want of content),
// as the editor's own counts go.
export function describeChange(
  before: EditableLayout,
  after: EditableLayout,
  labelFor: (w: LayoutWidget) => string,
  onPage: (w: LayoutWidget) => boolean = (w) => !w.hidden,
  // The cards selected, which one step past a single card reads as its move.
  group: readonly string[] = []
): string {
  if (after.scale !== before.scale) return `scale ${after.scale}%`;
  if (after.gap !== before.gap) return `card gap ${after.gap}px`;
  if (after.topGap !== before.topGap) return `top gap ${after.topGap}px`;
  // A phone's own arrangement alone (#828): the same, of the cards it has.
  if (!sameValue(after.phone, before.phone) && sameValue(after.sections, before.sections)) {
    const onPhone = (l: EditableLayout): EditableLayout => ({ ...l, sections: phoneWidgets(l.sections, l.phone), phone: undefined });
    if (!after.phone) return "phones follow the wide screen again";
    // A whole arrangement back after Reset phone layout, not the one card
    // that comes first.
    const [was, now] = [onPhone(before).sections, onPhone(after).sections];
    const flips = now.filter((w) => was.find((x) => x.id === w.id)?.hidden !== w.hidden).length;
    const sorted = was.every((w, i) => w.id === now[i]?.id);
    if (!before.phone && flips + (sorted ? 0 : 1) > 1) return "phones have their own arrangement again";
    return `on phones, ${describeChange(onPhone(before), onPhone(after), labelFor, onPage, group)}`;
  }
  // A section (#829) made, gone, named or folded; then a card in or out of
  // one.
  const had = new Map(before.areas?.map((a) => [a.id, a]));
  const has = new Map(after.areas?.map((a) => [a.id, a]));
  const was = new Map(before.sections.map((w) => [w.id, w]));
  const back = (after.areas ?? []).filter((a) => !had.has(a.id));
  const gone = (before.areas ?? []).filter((a) => !has.has(a.id));
  if (back.length + gone.length > 0) {
    const titles = (back.length > 0 ? back : gone).map((a) => a.title);
    const one = titles.length === 1;
    // Reset's and Revert's go with the rest of what they changed.
    const more = (back.length > 0 && gone.length > 0) || after.sections.some((w) => ["span", "height", "hidden"].some((k) => was.get(w.id)?.[k as "span"] !== w[k as "span"]));
    return `${titles.join(" and ")} ${back.length > 0 ? (one ? "is a section again" : "are sections again") : one ? "is no longer a section" : "are no longer sections"}${more ? ", and more changed with it" : ""}`;
  }
  for (const [id, a] of has) {
    if (a.title !== had.get(id)!.title) return `section named ${a.title}`;
    if (!a.collapsed !== !had.get(id)!.collapsed) return `${a.title} starts ${a.collapsed ? "closed" : "open"}`;
  }
  const live = after.sections.filter(onPage);
  const liveBefore = before.sections.filter(onPage).map((w) => w.id);
  // The same thing done to several at once (#830).
  const several = (of: (old: LayoutWidget, w: LayoutWidget) => boolean) => after.sections.filter((w) => was.has(w.id) && of(was.get(w.id)!, w));
  const other = several((old, w) => old.area !== w.area);
  if (other.length > 0) {
    const who = other.length > 1 ? `${other.length} cards` : labelFor(other[0]);
    const to = has.get(other[0].area ?? "");
    return to ? `${who} in ${to.title}` : `${who} out of ${had.get(was.get(other[0].id)?.area ?? "")?.title ?? "a section"}`;
  }
  const flipped = several((old, w) => old.hidden !== w.hidden);
  // "Now", as a copy taken back had never been hidden before.
  const flip = (hidden: boolean, one = true) => (hidden ? `${one ? "is" : "are"} hidden now` : "shown again");
  if (flipped.length > 0 && flipped.every((w) => w.hidden === flipped[0].hidden)) {
    // A whole section, hidden or shown as one.
    const area = has.get(flipped[0].area ?? "");
    const all = after.sections.filter((w) => w.area === flipped[0].area);
    if (area && all.length === flipped.length) return `${area.title} ${flip(flipped[0].hidden)}, with its ${all.length === 1 ? "card" : `${all.length} cards`}`;
    if (flipped.length > 1) return `${flipped.length} cards ${flip(flipped[0].hidden, false)}`;
  }
  const wider = several((old, w) => old.span !== w.span);
  if (wider.length > 1) return `${wider.length} cards' width`;
  const taller = several((old, w) => old.height !== w.height);
  if (taller.length > 1) return `${taller.length} cards' height`;
  for (const w of after.sections) {
    const old = was.get(w.id);
    if (!old) return `${labelFor(w)} added`;
    if (old.hidden !== w.hidden) return `${labelFor(w)} ${flip(w.hidden)}`;
    if (old.span !== w.span) return `${labelFor(w)} width ${w.span} of ${GRID_COLUMNS} columns`;
    if (old.height !== w.height) return w.height === undefined ? `${labelFor(w)} height automatic` : `${labelFor(w)} height ${w.height} pixels`;
  }
  const now = after.sections.map((w) => w.id);
  for (const w of before.sections) if (!now.includes(w.id)) return `${labelFor(w)} removed`;
  const moved = live.flatMap((w, i) => (liveBefore.includes(w.id) && liveBefore.indexOf(w.id) !== i ? [{ w, i, d: Math.abs(liveBefore.indexOf(w.id) - i) }] : []));
  // A whole section's place, among what the board has beside it.
  const [placesWas, places] = [before.sections.filter(onPage), live].map((l) => flowOf(l, (w) => w).map((i) => i.area ?? `/${i.cards[0].id}`));
  const section = places.find((p, i) => has.has(p) && placesWas[i] !== p && sameValue(places.filter((x) => x !== p), placesWas.filter((x) => x !== p)));
  // One step past what's beside it could have been the other's.
  const off = places.filter((p, i) => placesWas[i] !== p);
  if (section && off.length === 2) return `${off.map((p) => has.get(p)?.title ?? labelFor(live.find((w) => `/${w.id}` === p)!)).join(" and ")} swapped`;
  if (section) return `${has.get(section)!.title} at position ${places.indexOf(section) + 1} of ${places.length}`;
  if (group.length > 1 && group.every((id) => moved.some((m) => m.w.id === id))) return `${group.length} cards' places`;
  // Two that changed places can't say which was moved; otherwise the one
  // that went furthest is.
  if (moved.length === 2 && moved[0].d === moved[1].d) return `${labelFor(moved[0].w)} and ${labelFor(moved[1].w)} swapped`;
  if (moved.length > 0) {
    const { w } = moved.reduce((best, m) => (m.d > best.d ? m : best));
    // One card's move leaves the others in their order; several moved
    // together (#830) don't.
    const others = (ids: string[]) => ids.filter((id) => id !== w.id).join("\n");
    if (liveBefore.length === live.length && others(liveBefore) !== others(live.map((x) => x.id))) return "several cards' places";
    // Where it is, as its move is said: in its section, or on the board.
    const [at, of] = w.area ? [live.filter((x) => x.area === w.area).indexOf(w), live.filter((x) => x.area === w.area).length] : [places.indexOf(`/${w.id}`), places.length];
    return `${labelFor(w)} at position ${at + 1} of ${of}${w.area ? ` in ${has.get(w.area)?.title}` : ""}`;
  }
  return "the last change";
}
