// Change the page's address in place, its entry still one Next can go Back to.
// Next adds its own state to what a page sets, but only once its router is up,
// which is after the page's first effects: an address changed in one of those
// lost that state, and Back to it left the page before on the screen (#1349).
// The state isn't handed over to begin with, as Next takes that for a call of
// its own, and useSearchParams doesn't hear of the change.
export function replaceAddress(url: string): void {
  const kept: unknown = window.history.state;
  window.history.replaceState(null, "", url);
  if (kept && !window.history.state) window.history.replaceState(kept, "", url);
}
