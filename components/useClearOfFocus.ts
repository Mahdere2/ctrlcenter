"use client";

import { useEffect } from "react";

// The save lines that stick, each with the room it takes at the foot of the
// screen: its height, and above a phone's bottom bar, that too. The page's
// scroll padding is the most of them, so a control the keyboard reaches is
// scrolled clear of the line, not left under it (WCAG 2.4.11): on Your
// dashboard, 14 of 53 Tab stops ended partly under it, and 6 entirely.
const stuckBars = new Set<HTMLElement>();
// The ones the others stand on (#937): the height of the one in sight is
// --stuck-line, so the theme editor's changes sit above My account's word on
// saving, not under it. Each section has one of its own. On a phone the
// section's is there unseen, for the room it takes, and lifts nothing (#1347).
const lifting = new Set<HTMLElement>();
function padForStuckBars() {
  const root = document.documentElement.style;
  // One that has given way to another stays where the page has it, and
  // holds no room (#1371).
  const gaveWay = (el: HTMLElement) => getComputedStyle(el).position === "static";
  const under = Math.max(0, ...[...lifting].map((el) => (getComputedStyle(el).visibility === "hidden" || gaveWay(el) ? 0 : el.getBoundingClientRect().height)));
  if (under > 0) root.setProperty("--stuck-line", `${Math.ceil(under)}px`);
  else root.removeProperty("--stuck-line");
  // A section out of sight has a line of no height.
  const room = Math.max(
    0,
    ...[...stuckBars].map((el) => {
      const height = gaveWay(el) ? 0 : el.getBoundingClientRect().height;
      return height > 0 ? height + (parseFloat(getComputedStyle(el).bottom) || 0) : 0;
    })
  );
  if (room > 0) root.setProperty("scroll-padding-bottom", `${Math.ceil(room) + 8}px`);
  else root.removeProperty("scroll-padding-bottom");
}

// `lifts`: a line the others stand on. `givesWay`: it may give way to one of
// them, so what changes that measures them again.
export function useClearOfFocus(ref: { current: HTMLElement | null }, sticks: boolean, lifts = false, givesWay = false) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !sticks) return;
    stuckBars.add(el);
    if (lifts) lifting.add(el);
    padForStuckBars();
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(padForStuckBars);
    watch?.observe(el);
    window.addEventListener("resize", padForStuckBars);
    return () => {
      watch?.disconnect();
      window.removeEventListener("resize", padForStuckBars);
      stuckBars.delete(el);
      lifting.delete(el);
      padForStuckBars();
    };
  }, [ref, sticks, lifts, givesWay]);
}
