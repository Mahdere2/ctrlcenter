// Scroll a card of the layout editor into sight. On a phone the editor's bar
// is docked at the foot of the screen and grows with the controls of the card
// picked, so the room it takes is measured rather than known (#1312).
export function bringIntoSight(el: HTMLElement, smooth = false) {
  const bar = document.querySelector("[data-editor-bar]")?.getBoundingClientRect();
  el.style.scrollMarginBottom = bar ? `${Math.round(window.innerHeight - bar.top + 16)}px` : "";
  const still = !smooth || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
}
