"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import type { CardDrag } from "./usePointerReorder";

// The card being dragged (#312), floating under the pointer, slightly lifted:
// a grid card at its own size (scaled down when it's big, so the preview
// underneath stays visible), a tray widget as its chip. A portal, fixed to
// the viewport; inert. A section (#829) is its name alone, as it can be taller
// than the screen. `count`: how many go with it, itself among them (#830).
// `phoneView`: it's from the editor's picture of a phone, and looks as it
// does there (#828). `look`: the classes of the card's own look (#831), which
// are its place's on the board.
export function DragGhost({ drag, label, count = 1, phoneView, look = "", node }: { drag: CardDrag; label: string; count?: number; phoneView?: boolean; look?: string; node?: ReactNode }) {
  if (drag.from === null || drag.kind === "area") {
    return createPortal(
      <div
        aria-hidden
        className="pointer-events-none fixed z-[60] rounded-lg border border-violet-400 bg-[var(--background)] px-2.5 py-1.5 text-xs font-medium text-ink-80 shadow-xl"
        style={{ left: drag.x + 8, top: drag.y + 8 }}
      >
        {label}
      </div>,
      document.body
    );
  }
  const scale = Math.min(1, 420 / drag.width, 320 / drag.height);
  return createPortal(
    <div
      aria-hidden
      inert
      data-phone-view={phoneView || undefined}
      className="pointer-events-none fixed top-0 left-0 z-[60] origin-top-left rounded-2xl opacity-90 shadow-2xl ring-2 ring-violet-400"
      style={{
        width: drag.width,
        height: drag.height,
        transform: `translate(${drag.x - drag.grabX * scale}px, ${drag.y - drag.grabY * scale}px) scale(${scale})`,
      }}
    >
      <div className={look}>{node}</div>
      {count > 1 && (
        <span
          className="absolute bottom-full left-3 origin-bottom-left rounded-t-lg bg-violet-600 px-3 py-1 text-sm font-medium text-white"
          // Read at any size the card is drawn at.
          style={{ transform: `scale(${1 / scale})` }}
        >
          {count} cards
        </span>
      )}
    </div>,
    document.body
  );
}
