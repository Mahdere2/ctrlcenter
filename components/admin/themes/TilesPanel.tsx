"use client";

import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { useScrollFade } from "../useScrollFade";

// The tiles a field of the theme editor opens under it, its scenes (#1287) or
// its palettes (#1371), no taller than a list: whole, either was two or three
// screens of a phone, with the rest of the form below. `tiles` is for a field
// that moves among them itself.
export function TilesPanel({ id, tiles, className = "", children }: { id: string; tiles?: RefObject<HTMLDivElement | null>; className?: string; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  // They open at the one in use, as a list does, and in sight: pressed at the
  // foot of a phone's screen, the field opened them below it.
  useLayoutEffect(() => {
    const box = panel.current;
    if (!box) return;
    const tile = box.querySelector('[aria-pressed="true"]');
    if (tile) {
      const [b, t] = [box.getBoundingClientRect(), tile.getBoundingClientRect()];
      box.scrollTop += t.top - b.top - (b.height - t.height) / 2;
    }
    box.scrollIntoView?.({ block: "nearest" });
  }, []);
  useScrollFade(panel);
  return (
    <div ref={panel} id={id} className={`max-h-[max(14rem,min(32rem,60vh,100vh-20rem))] scroll-py-10 overflow-y-auto rounded-lg border border-fg/10 ${className}`}>
      <div ref={tiles} className="@container p-3">{children}</div>
    </div>
  );
}
