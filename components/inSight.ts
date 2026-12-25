// What the page itself keeps clear at its foot, for a phone's bottom bar or a
// save line that sticks (app/globals.css, useClearOfFocus): a margin of an
// element's own adds to it.
export const footPadding = (): number => parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0;

// Scroll a card to the top of what a sheet leaves of a small screen, under the
// tag on its frame (WidgetPanel): beneath the sheet, a card whose look was being
// chosen couldn't be seen (#1324).
export function showAbove(el: HTMLElement) {
  el.style.scrollMarginTop = "calc(1.5rem + env(safe-area-inset-top))";
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
}

// Scroll a card of the layout editor into sight. On a phone the editor's bar
// is docked at the foot of the screen and grows with the controls of the card
// picked, so the room it takes is measured rather than known (#1312).
export function bringIntoSight(el: HTMLElement, smooth = false) {
  const bar = document.querySelector("[data-editor-bar]")?.getBoundingClientRect();
  el.style.scrollMarginBottom = bar ? `${Math.max(0, Math.round(window.innerHeight - bar.top + 16 - footPadding()))}px` : "";
  const still = !smooth || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
}
