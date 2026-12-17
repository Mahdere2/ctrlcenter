// The reading page (#841): every feed widget a visitor can see, its stories
// together, newest first. Pure, so the merge and the keys are tested; the
// page (components/site-pages/ReadingPage.tsx) reads the feeds.
import type { Feed } from "./feed";

// How many stories each feed widget gives the page. A feed is parsed and
// cached whole (up to MAX_FEED_ENTRIES), so asking for more than its card
// shows reads nothing more from the network.
export const READING_PER_FEED = 30;

// How long the page waits for a feed before it's drawn without it: one on
// the same network answers well inside it, and a slow one is left for a
// reload rather than holding every other feed's stories.
export const READING_WAIT_MS = 2_500;

// What became of a feed widget's feeds for this page.
export type ReadingFeedState = "ok" | "empty" | "unreadable" | "late";

// One feed widget as the page's chips show it.
export type ReadingFeed = { id: string; name: string; state: ReadingFeedState };

// One story. `key` is what "read" is remembered by on the device: its link,
// or its title and time when it has none. `feeds` are the widgets that carry
// it (the same story in two is listed once). `picture` is this server's
// address for it, never the feed's own.
export type ReadingItem = {
  key: string;
  title: string;
  url: string;
  at: number | null;
  summary?: string;
  source?: string;
  feeds: string[];
  picture?: string;
};

// A widget's feed as read: null when it couldn't be, "late" when it hadn't
// answered in time.
export type ReadingSource = { id: string; title: string; feed: Feed | null | "late" };

// The chip's name for a widget: its own title, else its first feed's, as
// the card on the board names it.
export function readingName(title: string, feed: Feed | null | "late"): string {
  return title.trim() || (feed && feed !== "late" ? feed.title.trim() : "") || "Feed";
}

export function readingKey(item: { url: string; title: string; publishedAt: number | null }): string {
  return item.url || `${item.title}|${item.publishedAt ?? ""}`;
}

// Every widget's stories in one list, newest first. Each widget's list is
// newest first already (lib/feed.ts merges its feeds that way); an undated
// story takes the time of the dated one above it in its own list, so it
// stays beside its neighbours, and a list with no dates sinks below every
// dated story. A story two widgets carry (by its key) is listed once, with
// both. `picture` gives this server's address for a story's picture.
export function readingItems(
  sources: ReadingSource[],
  picture: (widget: string, image: string) => string
): { feeds: ReadingFeed[]; items: ReadingItem[] } {
  const feeds: ReadingFeed[] = sources.map(({ id, title, feed }) => ({
    id,
    name: readingName(title, feed),
    state: feed === "late" ? "late" : feed === null ? "unreadable" : feed.items.length === 0 ? "empty" : "ok",
  }));
  type Ranked = { item: ReadingItem; effective: number; order: number };
  const ranked: Ranked[] = [];
  const byKey = new Map<string, ReadingItem>();
  let order = 0;
  for (const { id, feed } of sources) {
    if (!feed || feed === "late") continue;
    let inherited = feed.items.find((i) => i.publishedAt !== null)?.publishedAt ?? Number.NEGATIVE_INFINITY;
    for (const i of feed.items) {
      if (i.publishedAt !== null) inherited = i.publishedAt;
      const key = readingKey(i);
      const seen = byKey.get(key);
      if (seen) {
        if (!seen.feeds.includes(id)) seen.feeds.push(id);
        continue;
      }
      const item: ReadingItem = {
        key,
        title: i.title,
        url: i.url,
        at: i.publishedAt,
        ...(i.summary ? { summary: i.summary } : {}),
        ...(i.source ? { source: i.source } : {}),
        feeds: [id],
        ...(i.image ? { picture: picture(id, i.image) } : {}),
      };
      byKey.set(key, item);
      ranked.push({ item, effective: inherited, order: order++ });
    }
  }
  ranked.sort((a, b) => (a.effective === b.effective ? a.order - b.order : b.effective - a.effective));
  return { feeds, items: ranked.map((r) => r.item) };
}

// The read stories remembered on the device: their keys, oldest first,
// kept to the newest READ_KEEP so the list can't grow for ever.
export const READ_KEEP = 1_000;

export function rememberRead(read: readonly string[], keys: readonly string[]): string[] {
  const adding = new Set(keys);
  const kept = read.filter((k) => !adding.has(k));
  return [...kept, ...keys].slice(-READ_KEEP);
}

export function forgetRead(read: readonly string[], keys: readonly string[]): string[] {
  const dropping = new Set(keys);
  return read.filter((k) => !dropping.has(k));
}

// The stored list, as it was written, or nothing for anything else.
export function parseRead(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((k): k is string => typeof k === "string").slice(-READ_KEEP) : [];
  } catch {
    return [];
  }
}
