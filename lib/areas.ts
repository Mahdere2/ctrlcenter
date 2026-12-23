// Sections of a board (#829): a title over some of its cards, which then
// move, hide and fold together. Stored as the board's `areas`, each with its
// title, and the section's id on the rows of its cards; `sections` is what
// the rows themselves have been called since 1.0, hence the other word here.
// Pure, and shared with the browser.

export type Area = {
  id: string;
  title: string;
  // It starts folded, until someone opens it on their device.
  collapsed?: boolean;
};

// As many as the editor makes, and as long as an id is.
export const MAX_AREAS = 24;
export const MAX_AREA_ID = 64;
export const MAX_AREA_TITLE = 60;
// A new one's title, and what one written into the file without any has.
export const NEW_AREA_TITLE = "New section";

type Placed = { hidden?: boolean; area?: string };

// What a board has one after another: a card on its own, or a section with
// its cards in order.
export type FlowItem<T> = { area: string | null; cards: T[] };

// A section is where its first card on show is, or its first of all while
// none is, and its cards stay together there, wherever the list has them.
export function flowOf<T>(list: readonly T[], placed: (item: T) => Placed): FlowItem<T>[] {
  const cards = new Map<string, T[]>();
  const first = new Map<string, T>();
  for (const item of list) {
    const { area, hidden } = placed(item);
    if (!area) continue;
    cards.set(area, [...(cards.get(area) ?? []), item]);
    const at = first.get(area);
    if (at === undefined || (placed(at).hidden && !hidden)) first.set(area, item);
  }
  return list.flatMap((item): FlowItem<T>[] => {
    const { area } = placed(item);
    if (!area) return [{ area: null, cards: [item] }];
    return first.get(area) === item ? [{ area, cards: cards.get(area)! }] : [];
  });
}

// The list with each section's cards together. `placed`, where more than the
// card itself says whether it's on show.
export const gathered = <T extends Placed>(list: readonly T[], placed: (item: T) => Placed = (x) => x): T[] => flowOf(list, placed).flatMap((item) => item.cards);

// The sections that have a card, hidden or not: one with none left goes. None
// at all is nothing to store.
export function areasUsed<A extends { id: string }>(areas: readonly A[] | null | undefined, rows: readonly Placed[]): A[] | undefined {
  const used = new Set(rows.map((r) => r.area));
  const seen = new Set<string>();
  const kept = (areas ?? []).filter((a) => used.has(a.id) && !seen.has(a.id) && seen.add(a.id));
  return kept.length > 0 ? kept : undefined;
}

// The rows, with none in a section that isn't there.
export function inKnownAreas<T extends Placed>(rows: readonly T[], areas: readonly { id: string }[] | undefined): T[] {
  const known = new Set(areas?.map((a) => a.id));
  return rows.map((row) => {
    if (row.area === undefined || known.has(row.area)) return row;
    const { area: _gone, ...rest } = row;
    void _gone;
    return rest as T;
  });
}

// A phone's own list (#828) once some cards joined a section it has other
// cards of: they go after the last of those, rather than have the section
// come up to where they were.
export function joinedOnPhone<R extends { widget: string }>(phone: readonly R[] | undefined, joining: ReadonlySet<string>, there: ReadonlySet<string>): R[] | undefined {
  if (!phone) return undefined;
  const rest = phone.filter((r) => !joining.has(r.widget));
  const last = rest.findLastIndex((r) => there.has(r.widget));
  if (last < 0) return [...phone];
  return [...rest.slice(0, last + 1), ...phone.filter((r) => joining.has(r.widget)), ...rest.slice(last + 1)];
}

// A new section's id: random, so one made later never takes up what a device
// remembers of one that's gone. crypto.randomUUID is only there over HTTPS.
export function newAreaId(taken: readonly { id: string }[] = []): string {
  for (;;) {
    const id = `s-${Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("")}`;
    if (!taken.some((a) => a.id === id)) return id;
  }
}
