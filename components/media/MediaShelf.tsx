"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import type { MediaCard, MediaTrouble } from "@/lib/media";
import { useViewerZone } from "@/components/PrefsProvider";
import { clock, daysFrom, useMounted } from "@/components/monitor/kit/time";
import { daysToDate, formatInZone } from "@/lib/datetime";
import { useNow } from "@/components/useNow";

// A row of the Media page (#840): posters with their titles, as streaming
// apps show them. On a phone it scrolls sideways, each poster snapping to
// the edge; on a wider screen the posters wrap. Read only: nothing in it
// opens or changes anything.
export type ShelfKind = "added" | "airs" | "out";

export default function MediaShelf({
  title,
  kind,
  cards,
  empty,
  more = null,
  notes = [],
  trouble = [],
}: {
  title: string;
  kind: ShelfKind;
  cards: MediaCard[];
  // What it says when there's nothing in it.
  empty: string;
  // What it says of what's past its cards: "And 12 more episodes this
  // week."
  more?: string | null;
  // What it says of a source it couldn't read whole ("Jellyfin can't be
  // read just now…"), and, on an admin's page alone, which integration and
  // why.
  notes?: string[];
  trouble?: MediaTrouble[];
}) {
  const heading = useId();
  // One clock for the row, for its "tomorrow" and "yesterday".
  const now = useNow(60_000);
  const [row, overflows] = useOverflows<HTMLDivElement>(cards.length);
  // Home and End go to the row's ends, as in a list.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.key !== "Home" && e.key !== "End") || e.target !== e.currentTarget) return;
    e.preventDefault();
    e.currentTarget.scrollTo({ left: e.key === "Home" ? 0 : e.currentTarget.scrollWidth });
  };
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-3">
      <h2 id={heading} className="text-xl font-semibold">
        {title}
      </h2>
      {/* What everyone is told first: what it couldn't read, or, with no
          cards and nothing to say of that, why it's empty. A source that's
          slow or can't be read: its line says it all. */}
      {notes.length > 0 ? (
        <div className="flex flex-col gap-1">
          {notes.map((n) => (
            <p key={n} className="text-sm text-ink-60">
              {n}
            </p>
          ))}
        </div>
      ) : (
        cards.length === 0 && <p className="text-ink-60">{empty}</p>
      )}
      {/* Then, on an admin's page alone, which integration and why (#840's
          second try-out: it came before the row's own words, under a line
          that said only admins saw which, where the kind was everyone's). */}
      {trouble.length > 0 && (
        <div className="text-xs text-ink-60">
          <p id={`${heading}-trouble`}>Seen by admins only:</p>
          <ul aria-labelledby={`${heading}-trouble`} className="flex flex-col">
            {/* The link is the words after it, as wide as a finger at the
                least: a short name ("Plex") was 26px wide. */}
            {trouble.map((t) => (
              <li key={t.href}>
                {t.name}: {t.line}.{" "}
                <Link href={t.href} className="underline underline-offset-2 hover:text-ink-80 max-md:inline-flex max-md:min-h-11 max-md:min-w-11 max-md:items-center">
                  Open it in Integrations
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {cards.length > 0 && (
        // A Tab stop when it runs past the screen, so it can be scrolled
        // from the keyboard; one that doesn't, as the wider screens' grid
        // never does, is none (#840's try-out). On a phone it runs to the
        // screen's edges, its list as wide as its cards with the page's
        // margin at both ends: the scroller's own end padding was left out,
        // and the last card sat against the edge.
        <div
          ref={row}
          tabIndex={overflows ? 0 : undefined}
          onKeyDown={overflows ? onKeyDown : undefined}
          role="group"
          aria-labelledby={heading}
          data-media-row={kind}
          className="-mx-6 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:thin] focus-visible:outline-2 focus-visible:-outline-offset-2 sm:mx-0 sm:overflow-visible sm:focus-visible:outline-offset-2"
        >
          <ul className="flex w-max snap-x snap-mandatory scroll-px-6 gap-4 px-6 sm:grid sm:w-auto sm:snap-none sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] sm:gap-x-5 sm:gap-y-6 sm:px-0">
            {cards.map((c) => (
              <li key={c.key} className="w-32 shrink-0 snap-start sm:w-auto">
                <Card card={c} kind={kind} now={now} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {more && <p className="text-sm text-ink-60">{more}</p>}
    </section>
  );
}

// Whether the element's content runs past it sideways, as it's laid out
// now: measured once the page is up, and again as it or its list resizes.
// `count`: what it holds, which may bring it or take it away.
function useOverflows<T extends HTMLElement>(count: number) {
  const ref = useRef<T>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    // A ResizeObserver reports each element once on observing it, so this
    // measures at once too.
    const observer = new ResizeObserver(() => setOverflows(el.scrollWidth > el.clientWidth + 1));
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [count]);
  return [ref, overflows] as const;
}

function Card({ card, kind, now }: { card: MediaCard; kind: ShelfKind; now: number }) {
  // A film's year; an episode is told by its code, not its show's year.
  const sub = [card.year && kind !== "airs" ? String(card.year) : "", card.detail].filter(Boolean).join(" · ");
  return (
    // Its name and what's under it in full on hover, as two lines may cut
    // them short (a card can't be pressed, so there's nothing else to hover
    // for). On the lines themselves, not the card: a title on the card
    // became its name, which a screen reader read before the heading's
    // same words. A word too long for the card breaks, and the "…" ends it.
    <article className="flex flex-col gap-2" data-media-card>
      <Poster src={card.poster} name={card.name} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <h3 title={card.name} className="line-clamp-2 text-sm leading-snug font-semibold [overflow-wrap:anywhere]">
          {card.name}
        </h3>
        {sub && (
          <p title={sub} className="line-clamp-2 text-xs text-ink-70 [overflow-wrap:anywhere]">
            {sub}
          </p>
        )}
        <When card={card} kind={kind} now={now} />
        {/* Where to watch it. */}
        {card.on?.length ? <p className="text-xs text-ink-60">On {card.on.join(" and ")}</p> : null}
      </div>
    </article>
  );
}

// The poster, through CtrlCenter (lib/media.ts), or the title's first
// letter when there's none or it can't be had: gone, not an image, or too
// big, which the route answers with an error, never the browser's broken
// picture (#840's try-out).
function Poster({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex aspect-[2/3] w-full items-center justify-center overflow-hidden rounded-xl bg-fg/[0.08] shadow-sm ring-1 ring-fg/10">
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- a poster from the site's own route, sized by the server
        <img
          // One that failed before the page came to life fired its error
          // with nobody listening: it's found here, as the reading page's
          // pictures are.
          ref={(img) => {
            if (img?.complete && img.naturalWidth === 0) setFailed(true);
          }}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden className="text-3xl font-semibold text-ink-50">
          {name.trim().charAt(0).toUpperCase()}
        </span>
      )}
    </div>
  );
}

// When: "Added yesterday", "Tomorrow, 9:00 PM", "Digital · Dec 19",
// in the viewer's zone, so nothing until the page is up (#752). A film's
// day is a date, the same in every zone.
function When({ card, kind, now }: { card: MediaCard; kind: ShelfKind; now: number }) {
  const { timezone, zoneTag } = useViewerZone();
  const mounted = useMounted();
  const release = card.release?.length ? releaseWords(card.release) : "";
  // No date yet, as an episode not given an air date: no line for it.
  if (card.at === null) return release ? <p className="text-xs text-ink-60">{release}</p> : null;
  if (!mounted) return <p className="text-xs text-ink-60">{release || "\u00a0"}</p>;
  // Added in the future, by the server's clock against this one's: today.
  const at = kind === "added" ? Math.min(card.at, now) : card.at;
  // A date is shown in UTC, where it's kept as that day's midnight.
  const zone = card.allDay ? "UTC" : timezone;
  // A release is on the page only while the site counts it as today or
  // later (lib/media.ts): a viewer whose zone is ahead of the site's, past
  // its midnight, is told "today", not "yesterday", of one still coming
  // there (#840's review).
  const days = card.allDay ? Math.max(0, daysToDate(now, at, timezone)) : daysFrom(at, now, timezone);
  const day = (past: boolean) => {
    if (days === 0) return "today";
    if (days === -1) return "yesterday";
    if (days === 1) return "tomorrow";
    if ((past && days > -7 && days < 0) || (!past && days > 1 && days < 7)) return formatInZone(new Date(at), zone, { weekday: "long" });
    // A year that isn't this one, said: "Added Nov 12, 2025".
    const year = (ms: number, z: string) => formatInZone(new Date(ms), z, { year: "numeric" });
    const otherYear = past && year(at, zone) !== year(now, timezone);
    return formatInZone(new Date(at), zone, { month: "short", day: "numeric", ...(otherYear ? { year: "numeric" } : {}) });
  };
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  let text: string;
  if (kind === "added") text = `Added ${day(true)}`;
  else if (kind === "airs") text = `${cap(day(false))}, ${clock(at, timezone, zoneTag)}`;
  else text = [release, cap(day(false))].filter(Boolean).join(" · ");
  return <p className="text-xs text-ink-60">{text}</p>;
}

// How a film comes out that day: "In cinemas", "In cinemas and digital",
// "Digital and on disc".
const RELEASE_WORDS = { Cinemas: "in cinemas", Digital: "digital", Physical: "on disc" } as const;
function releaseWords(release: NonNullable<MediaCard["release"]>): string {
  const words = release.map((r) => RELEASE_WORDS[r]);
  const said = words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
  return said.charAt(0).toUpperCase() + said.slice(1);
}
