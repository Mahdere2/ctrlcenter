// Focus for whatever takes the place of a control that's going (#1197): once
// the page is drawn again, and only if focus was left on nothing, so a press
// on something else, or a question that opened meanwhile, keeps it.
export function focusWhereLost(find: () => HTMLElement | null | undefined) {
  requestAnimationFrame(() => {
    const at = document.activeElement;
    if (at && at !== document.body && at.isConnected) return;
    find()?.focus();
  });
}
