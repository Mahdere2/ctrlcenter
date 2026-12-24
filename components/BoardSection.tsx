"use client";

import { useId, type ReactNode } from "react";
import type { Area } from "@/lib/areas";
import { CardsInSection } from "./SectionTitle";

// A section's cards, laid out as the board's are (packGrid.ts), on the page
// and in the editor.
export const areaGridClass = (phoneView = false) => `grid grid-cols-1 gap-x-8 gap-y-8 ${phoneView ? "" : "md:max-lg:grid-cols-2 lg:grid-cols-24 md:items-start"}`;

// What its title looks like, over cards' own headings.
export const AREA_TITLE = "min-w-0 text-xl font-semibold text-ink-90 [overflow-wrap:anywhere]";

// A section on the board (#829): its title, which folds and opens it, over its
// cards. What's folded goes by `data-open` alone, so the first paint can have
// it as this device left it, before React does (areaFolds.ts). Without
// `onToggle` it's open and stays so: while someone is customizing, every card
// is there to pin or hide, and on a wall screen nobody may be there to open
// one a stray tap had folded.
export function BoardSection({
  area,
  fold,
  open,
  onToggle,
  count,
  lastWide,
  lastSmall,
  className,
  style,
  children,
}: {
  area: Area;
  // Its key among what this device remembers.
  fold: string;
  open: boolean;
  onToggle?: () => void;
  // How many cards it has, said while they're folded away.
  count: number;
  // Nothing comes after it on a wide screen, and on a small one, which may
  // have an order of its own (#828).
  lastWide: boolean;
  lastSmall: boolean;
  className: string;
  style?: React.CSSProperties;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div
      data-area-id={area.id}
      data-fold={onToggle && fold}
      data-open={open}
      role="group"
      aria-labelledby={`${id}-title`}
      // Folded or not may be the first paint's doing, as its place in the grid
      // is (#957).
      suppressHydrationWarning
      className={`group/area ${className}`}
      style={style}
    >
      <h2 id={`${id}-title`} className={`on-page group-data-[open=true]/area:mb-4 ${AREA_TITLE}`}>
        {onToggle ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            suppressHydrationWarning
            onClick={onToggle}
            // The whole row under a finger, with the arrow at its end; on a
            // wide screen that was a board's width of nothing to press.
            className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-2 rounded-lg px-2 text-left lg:w-fit lg:max-w-[calc(100%+1rem)] outline-offset-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-[color:var(--scene-from)]"
          >
            <span className="min-w-0">{area.title}</span>{" "}
            <span className="shrink-0 text-sm font-normal whitespace-nowrap text-ink-60 group-data-[open=true]/area:hidden">
              {count === 1 ? "1 card" : `${count} cards`}
            </span>
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
              className="shrink-0 text-ink-55 max-lg:ml-auto transition-transform group-data-[open=true]/area:rotate-90 motion-reduce:transition-none"
            >
              <path d="M9 18l6-6-6-6" />
            </svg>
          </button>
        ) : (
          <span className="flex min-h-11 items-center">{area.title}</span>
        )}
      </h2>
      <div id={id} data-area-grid suppressHydrationWarning className={`${areaGridClass()} group-data-[open=false]/area:hidden`}>
        <CardsInSection>{children}</CardsInSection>
      </div>
      {/* Where it ends: the board's next cards, a card's gap below, read as
          its own. */}
      {!(lastWide && lastSmall) && (
        <div aria-hidden data-area-end className={`mt-6 border-b border-fg/15 group-data-[open=false]/area:mt-1 ${lastWide ? "lg:hidden" : lastSmall ? "max-lg:hidden" : ""}`} />
      )}
    </div>
  );
}
