import type { MediaCard } from "@/lib/media";
import { clock, daysFrom } from "@/components/monitor/kit/time";
import { daysToDate, formatInZone, type TimeFormat } from "@/lib/datetime";

// What a title of the Media page's says of itself beside its name, the same
// on the page, on a board's card (#1202) and on a kiosk's ambient view.

// Which of the page's rows it's in: added, airing, or coming out.
export type ShelfKind = "added" | "airs" | "out";
// Each row's anchor on the page, for a card's View all to land on it.
export const ROW_ANCHORS: Record<ShelfKind, string> = { added: "recently-added", airs: "this-week", out: "coming-soon" };

// A film's year and its details; an episode is told by its code, not its
// show's year.
export const mediaDetail = (card: Pick<MediaCard, "year" | "detail">, kind: ShelfKind): string =>
  [card.year && kind !== "airs" ? String(card.year) : "", card.detail].filter(Boolean).join(" · ");

// "Added yesterday", "Tomorrow, 9:00 PM", "Digital · Dec 19", in `timezone`,
// the viewer's. A film's day is a date, the same in every zone. "" with
// neither a date nor a release.
export function mediaWhen(card: Pick<MediaCard, "at" | "allDay" | "release">, kind: ShelfKind, now: number, timezone: string, zoneTag: string | undefined, format: TimeFormat = "12h"): string {
  const release = releaseWords(card.release ?? []);
  if (card.at === null) return release;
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
  if (kind === "added") return `Added ${day(true)}`;
  if (kind === "airs") return `${cap(day(false))}, ${clock(at, timezone, zoneTag, format)}`;
  return [release, cap(day(false))].filter(Boolean).join(" · ");
}

// How a film comes out that day: "In cinemas", "In cinemas and digital",
// "Digital and on disc".
const RELEASE_WORDS = { Cinemas: "in cinemas", Digital: "digital", Physical: "on disc" } as const;
export function releaseWords(release: NonNullable<MediaCard["release"]>): string {
  if (release.length === 0) return "";
  const words = release.map((r) => RELEASE_WORDS[r]);
  const said = words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
  return said.charAt(0).toUpperCase() + said.slice(1);
}
