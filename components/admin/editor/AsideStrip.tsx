"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

// A small stand-in for an editor's aside (#1268), along the top of the
// screen once that has scrolled out of sight above: on a phone or a tablet a
// theme's preview is over its fields, and was a screen and a half above the
// font being picked. It's laid over the form rather than in it, so nothing
// moves as it comes and goes, and it ends with the form. Where the aside has
// a column of its own beside the form, it stays in sight and this isn't
// drawn.
//
// For the eye alone: what it shows is in the aside.
export default function AsideStrip({ of, children }: { of: RefObject<HTMLElement | null>; children: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null);
  // How far down it sticks, under the admin's bar on a phone; null while the
  // aside is in sight.
  const [top, setTop] = useState<number | null>(null);

  useEffect(() => {
    const aside = of.current;
    if (!aside || typeof IntersectionObserver === "undefined") return;
    let watch: IntersectionObserver | null = null;
    const look = () => {
      watch?.disconnect();
      // No height where it's hidden.
      const bar = document.querySelector("[data-admin-bar]")?.getBoundingClientRect().height ?? 0;
      watch = new IntersectionObserver(
        (seen) => {
          const last = seen[seen.length - 1];
          setTop(!last.isIntersecting && last.boundingClientRect.bottom <= bar + 1 ? bar : null);
        },
        { rootMargin: `${-Math.floor(bar)}px 0px 0px 0px` }
      );
      watch.observe(aside);
    };
    look();
    window.addEventListener("resize", look);
    return () => {
      window.removeEventListener("resize", look);
      watch?.disconnect();
    };
  }, [of]);

  // A field the keyboard reaches is scrolled clear of it, not left under it
  // (WCAG 2.4.11).
  useEffect(() => {
    const height = strip.current?.getBoundingClientRect().height;
    if (top === null || !height) return;
    const root = document.documentElement.style;
    root.setProperty("scroll-padding-top", `${Math.ceil(top + height) + 8}px`);
    return () => void root.removeProperty("scroll-padding-top");
  }, [top]);

  if (top === null) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-20 @[900px]:hidden">
      <div
        ref={strip}
        data-aside-strip
        style={{ top }}
        className="pointer-events-auto sticky border-b border-fg/10 bg-[var(--background)] px-4 py-2 shadow-lg shadow-black/20 transition-opacity duration-150 sm:px-5 starting:opacity-0"
      >
        {children}
      </div>
    </div>
  );
}
