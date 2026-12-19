"use client";

import { useEffect } from "react";

// How often a board with integration tiles is drawn again while it's open:
// the Monitor's pace, whose cache answers within it (lib/monitor.ts), so
// the services are asked no more often for it.
export const LIVE_TILE_MS = 30_000;

// A board's integration tiles kept current while the page is open and
// seen (#1171: a phone or a wall screen left open showed what was playing
// when it was opened). Not while the tab is hidden; on coming back to it
// after a while, at once.
export function useLiveTiles(on: boolean, refresh: () => void): void {
  useEffect(() => {
    if (!on) return;
    let last = Date.now();
    const draw = () => {
      if (document.visibilityState !== "visible") return;
      last = Date.now();
      refresh();
    };
    const timer = setInterval(draw, LIVE_TILE_MS);
    const back = () => {
      if (Date.now() - last >= LIVE_TILE_MS) draw();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [on, refresh]);
}
