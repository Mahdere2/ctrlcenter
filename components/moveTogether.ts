// Moving several cards of a list as one (#830). They land side by side, in the
// order they were in, wherever they started. Pure, and generic over the item.

// The members where the one at `from` would go on its own: a drag's drop.
export function gatherAt<T>(list: readonly T[], isMember: (item: T) => boolean, from: number, to: number): T[] {
  const members = list.filter(isMember);
  const moved = [...list];
  const [held] = moved.splice(from, 1);
  moved.splice(to, 0, held);
  return moved.flatMap((item) => (item === held ? members : isMember(item) ? [] : [item]));
}

// The members one place earlier or later, past the next card that isn't one
// of them. Ones apart come together first, at the end they're moving toward.
export function stepTogether<T>(list: readonly T[], isMember: (item: T) => boolean, dir: 1 | -1): T[] {
  const members = list.filter(isMember);
  const rest = list.filter((item) => !isMember(item));
  const edge = dir < 0 ? list.findIndex(isMember) : list.findLastIndex(isMember);
  if (edge < 0) return [...list];
  const before = list.slice(0, edge).filter((item) => !isMember(item)).length;
  const at = Math.min(rest.length, Math.max(0, before + dir));
  return [...rest.slice(0, at), ...members, ...rest.slice(at)];
}

// A whole list after the moved ones took new places among those on show:
// each goes right before the shown one now after it, or after the last. The
// rest stay where they are, so a hidden one comes back where it was left.
export function placeAmong<T>(all: readonly T[], shown: readonly T[], isMoved: (item: T) => boolean): T[] {
  const moved = shown.filter(isMoved);
  const still = shown.filter((x) => !isMoved(x));
  const out = all.filter((x) => !moved.includes(x));
  for (let i = shown.length - 1; i >= 0; i--) {
    if (!isMoved(shown[i])) continue;
    const next = shown[i + 1];
    const last = still.at(-1);
    out.splice(next !== undefined ? out.indexOf(next) : last !== undefined ? out.indexOf(last) + 1 : out.length, 0, shown[i]);
  }
  return out;
}
