// Focus for whatever takes the place of a control that's going (#1197): once
// the page is drawn again, and only if focus was left on nothing, so a press
// on something else, or a question that opened meanwhile, keeps it. On a busy
// device the control can still be there for a frame or more, or what takes
// its place not be yet, so it's looked for a few times.
export function focusWhereLost(find: () => HTMLElement | null | undefined) {
  const going = document.activeElement;
  const look = (more: number) =>
    requestAnimationFrame(() => {
      const at = document.activeElement;
      const lost = !at || at === document.body || !at.isConnected;
      const to = lost ? find() : null;
      if (to) to.focus();
      else if ((lost || at === going) && more > 0) look(more - 1);
    });
  look(10);
}
