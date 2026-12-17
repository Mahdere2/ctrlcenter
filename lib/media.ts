// The household's Media page (#840): what's new to watch on Plex and
// Jellyfin, and what's coming from Sonarr and Radarr, read only, for the
// people an admin chose. Server-side only.
//
// What leaves the server is the titles, years, episode codes, dates and
// which kind of server has it ("Plex"): never a server's name or address,
// a file path, a user, or a link into a service. Each poster is named by a
// token that stands for one image an integration listed, and the poster
// route (app/api/media/poster) fetches only what a token stands for, from
// the integration it came from, with that integration's key: the browser
// never names a path, a server or an address.
import { createHash, createHmac, randomBytes } from "node:crypto";
import type { Integration, MediaSettings, MediaSource } from "./schema";
import { isMediaSource } from "./schema";
import { swrCache } from "./swr-cache";
import { globalSingleton } from "./singleton";
import { log, errorReason } from "./log";
import { dayKeyAt } from "./calendar";
import { isServiceConfigured } from "./services/registry";
import { resolveIntegration } from "./services/resolve";
import { SERVICE_META } from "./services/ids";
import { getPlexShelf, plexImage, ARTWORK_PATH } from "./services/plex";
import { getJellyfinShelf, jellyfinImage } from "./services/jellyfin";
import { arrPoster, getArrComing, RELEASE_KINDS, type ArrComingItem, type ArrRelease, type ArrReleaseKind } from "./services/arr";
import type { MediaShelfKind, ShelfItem } from "./services/shelf";

export { canSeeMedia, mediaForViewer } from "./media-access";

// The integrations feeding the page: the ones the admin chose that are
// still there, switched on, set up, and of a kind that can feed it, in
// the admin's order.
export type MediaFeed = Integration & { type: MediaSource };
export function mediaFeeds(media: Pick<MediaSettings, "integrations">, integrations: readonly Integration[]): MediaFeed[] {
  const chosen = new Set(media.integrations);
  return integrations.filter((i): i is MediaFeed => chosen.has(i.id) && isMediaSource(i.type) && isServiceConfigured(i));
}

// --- What the page shows ---

export type MediaCard = {
  key: string;
  kind: MediaShelfKind | "movie";
  name: string;
  year: number | null;
  detail: string;
  // When it was added, or when it airs or comes out.
  at: number | null;
  // A film's: `at` is the day it comes out, as that day's UTC midnight,
  // and `release` every way it comes out that day ("Cinemas", "Digital").
  allDay?: true;
  release?: ArrReleaseKind[];
  // Where to watch it: the kinds of server that have it ("Plex").
  on?: string[];
  // The poster's address on CtrlCenter, or null for none.
  poster: string | null;
};

export type MediaRow = {
  cards: MediaCard[];
  // What there was past the cards shown: episodes in This week on TV,
  // else cards.
  more: number;
  // Whether anything the admin chose feeds this row at all.
  fed: boolean;
  // Whether a source of it couldn't be read, and had nothing from before.
  unread: boolean;
};

export type MediaPage = { recent: MediaRow; episodes: MediaRow; movies: MediaRow };

// A poster a token stands for: the integration it came from, by id and
// kind, and the image as that integration named it.
export type PosterRef = { integration: string; type: MediaSource; ref: string };

// The most cards a row shows; past them, it says how many more there are.
// A busy week of television is read whole, and with a show's episodes on a
// day one card, a heavy household's week fits: ten shows every night and
// eight seasons out at once (#840's try-out stopped at 24).
export const MEDIA_ROW_CAP = 100;
// How long a reading is kept before the next visit reads again: the page
// is open to people who aren't admins, so a stream of visits never becomes
// a stream of requests to the media servers.
const READING_MS = 2 * 60_000;

// What one integration said, kept beside the reading: a source that fails
// keeps what it said before.
type FeedReading = { ok: boolean; items: (ShelfItem | ArrComingItem)[] };
type Reading = { feeds: Record<string, FeedReading>; posters: Map<string, PosterRef> };

const readings = swrCache<Reading>("media", READING_MS);

// A secret of this process's own, that a poster's token and a card's key
// are sealed with: what the page hands a visitor says nothing of an
// integration's id, address or key, and offers no way to check a guess at
// one against it. A restart makes new ones, as it empties what they name.
const PAGE_SECRET = globalSingleton("__ctrlcenterMediaPageSecret", () => randomBytes(32));
const sealed = (text: string, length: number) => createHmac("sha256", PAGE_SECRET).update(text).digest("hex").slice(0, length);

// A poster's token, and the key its bytes are held by: the image as the
// integration named it, and which server that integration reaches, by its
// address and key as resolved. An integration pointed at another server
// lists other posters under new tokens, so the old server's artwork, held
// under the old ones, is never shown for the new server's ("movie 30" on
// each box is a different film).
export function posterToken(feed: Pick<Integration, "id" | "type" | "url" | "username" | "password" | "apiKey" | "allowInsecureTls">, ref: string): string {
  const { url, username, apiKey } = resolveIntegration(feed);
  return sealed(`${feed.id}\n${feed.type}\n${url}\n${username}\n${apiKey}\n${ref}`, 32);
}
export const POSTER_TOKEN = /^[0-9a-f]{32}$/;
export const posterHref = (token: string) => `/api/media/poster/${token}`;

// The reading's key: every feed's address and credentials, so a changed
// key or address reads afresh.
function readingKey(feeds: readonly MediaFeed[]): string {
  const h = createHash("sha256");
  for (const f of feeds) h.update(`${f.id}\n${f.type}\n${f.url}\n${f.username}\n${f.password}\n${f.apiKey}\n\n`);
  return h.digest("hex");
}

async function readFeed(feed: MediaFeed, now: number): Promise<(ShelfItem | ArrComingItem)[]> {
  const { url, apiKey } = resolveIntegration(feed);
  const cfg = { url, apiKey };
  switch (feed.type) {
    case "plex":
      return getPlexShelf(cfg);
    case "jellyfin":
      return getJellyfinShelf(cfg);
    case "sonarr":
    case "radarr":
      return getArrComing(feed.type, cfg, now);
  }
}

async function read(feeds: readonly MediaFeed[], prev: Reading | undefined): Promise<Reading> {
  const now = Date.now();
  const results = await Promise.allSettled(feeds.map((f) => readFeed(f, now)));
  const out: Reading = { feeds: {}, posters: new Map() };
  feeds.forEach((f, i) => {
    const r = results[i];
    if (r.status === "fulfilled") out.feeds[f.id] = { ok: true, items: r.value };
    else {
      log.debug("media feed unread", { integration: f.id, reason: errorReason(r.reason) });
      out.feeds[f.id] = { ok: false, items: prev?.feeds[f.id]?.items ?? [] };
    }
    for (const item of out.feeds[f.id].items) {
      if (item.image === null) continue;
      out.posters.set(posterToken(f, item.image), { integration: f.id, type: f.type, ref: item.image });
    }
  });
  return out;
}

async function reading(feeds: readonly MediaFeed[]): Promise<Reading> {
  const key = readingKey(feeds);
  const value = await readings.get(key, async (prev) => read(feeds, prev?.value));
  // One set of feeds at a time: a reading for what the admin chose before
  // goes.
  readings.deleteWhere((k) => k !== key);
  return value ?? (await read(feeds, undefined));
}

const label = (type: MediaSource) => SERVICE_META[type].label;

// "S02E03–E05", or "S01E10–S02E01" across seasons: the first and the last
// of a show's episodes on a day, by their numbers.
function episodeRange(items: readonly ArrComingItem[]): string {
  const numbered = items.filter((i) => i.season !== undefined && i.episode !== undefined);
  if (numbered.length !== items.length || numbered.length < 2) return "";
  numbered.sort((a, b) => a.season! - b.season! || a.episode! - b.episode!);
  const pad = (n: number) => String(n).padStart(2, "0");
  const [first, last] = [numbered[0], numbered[numbered.length - 1]];
  const from = `S${pad(first.season!)}E${pad(first.episode!)}`;
  return last.season === first.season ? `${from}–E${pad(last.episode!)}` : `${from}–S${pad(last.season!)}E${pad(last.episode!)}`;
}

// The page's rows from what the feeds said. `zone` is the site's: a
// show's episodes on one of its days are one card.
export function mediaRows(feeds: readonly MediaFeed[], r: Reading, now = Date.now(), zone = "UTC"): MediaPage {
  const poster = (f: MediaFeed, image: string | null) => (image === null ? null : posterHref(posterToken(f, image)));
  const of = (types: MediaSource[]) => feeds.filter((f) => types.includes(f.type));

  // Recently added: newest first. A film both servers have is one card
  // saying both, and a show's new episodes and seasons are one card for
  // the show, as a streaming app's "new episodes".
  const servers = of(["plex", "jellyfin"]);
  const recent: MediaCard[] = [];
  const seen = new Map<string, { card: MediaCard; episodes: Set<string> }>();
  const added = servers
    .flatMap((f) => (r.feeds[f.id]?.items ?? []).map((item) => ({ f, item: item as ShelfItem })))
    .sort((a, b) => (b.item.at ?? 0) - (a.item.at ?? 0));
  for (const { f, item } of added) {
    const show = item.kind === "episode" || item.kind === "season" || item.kind === "show";
    const same = show ? `show\n${item.name.toLowerCase()}` : `${item.kind}\n${item.name.toLowerCase()}\n${item.year ?? ""}\n${item.detail.toLowerCase()}`;
    const had = seen.get(same);
    if (had) {
      const { card, episodes } = had;
      if (!card.on?.includes(label(f.type))) card.on = [...(card.on ?? []), label(f.type)];
      if (!card.poster) card.poster = poster(f, item.image);
      if (item.kind === "episode") episodes.add(item.detail.toLowerCase());
      if (episodes.size > 1) card.detail = `${episodes.size} new episodes`;
      continue;
    }
    const card: MediaCard = {
      key: sealed(`${f.id}\n${item.id}`, 16),
      kind: show ? "show" : item.kind,
      name: item.name,
      year: item.year,
      detail: item.detail,
      at: item.at,
      on: [label(f.type)],
      poster: poster(f, item.image),
    };
    seen.set(same, { card, episodes: new Set(item.kind === "episode" ? [item.detail.toLowerCase()] : []) });
    recent.push(card);
  }

  // What's coming. An episode or a film two *arrs list (an HD and a 4K
  // Sonarr) is one card, by which one it is rather than how each writes
  // it: at the sooner of their times, with the fuller of their details
  // ("S01E04 · The Hollow" over a "S01E04" not yet named), the first
  // poster, and a film's releases from both.
  type Coming = { card: MediaCard; item: ArrComingItem; releases: ArrRelease[]; hasFile: boolean };
  const coming = (types: MediaSource[]): Coming[] => {
    const cards = new Map<string, Coming>();
    for (const f of of(types)) {
      for (const i of r.feeds[f.id]?.items ?? []) {
        const item = i as ArrComingItem;
        const had = cards.get(item.same);
        if (had) {
          const { card } = had;
          if (item.at !== null && (card.at === null || item.at < card.at)) card.at = item.at;
          if (item.detail.length > card.detail.length) card.detail = item.detail;
          card.poster ??= poster(f, item.image);
          had.releases.push(...(item.releases ?? []));
          had.hasFile ||= item.hasFile === true;
          continue;
        }
        cards.set(item.same, {
          item,
          releases: [...(item.releases ?? [])],
          hasFile: item.hasFile === true,
          card: {
            key: sealed(`${f.id}\n${item.id}`, 16),
            kind: f.type === "sonarr" ? "episode" : "movie",
            name: item.name,
            year: item.year,
            detail: item.detail,
            at: item.at,
            poster: poster(f, item.image),
          },
        });
      }
    }
    return [...cards.values()];
  };
  const soonest = (a: { card: MediaCard }, b: { card: MediaCard }) => (a.card.at ?? Infinity) - (b.card.at ?? Infinity);

  // This week on TV: a show's episodes on one day are one card, at the
  // first one's time ("3 episodes · S02E03–E05"), as Recently added's "2
  // new episodes": a season out at once, or two back to back, is one
  // poster, not a row of the same one.
  // Still to come, or aired in the last day; soonest first.
  const days = new Map<string, Coming[]>();
  for (const c of coming(["sonarr"])
    .filter((c) => c.card.at === null || c.card.at >= now - 86_400_000)
    .sort(soonest)) {
    const day = `${c.item.series ?? c.item.same}\n${c.card.at === null ? "" : dayKeyAt(c.card.at, zone)}`;
    days.set(day, [...(days.get(day) ?? []), c]);
  }
  const episodes = [...days.entries()].map(([day, group]): { card: MediaCard; count: number } => {
    if (group.length === 1) return { card: group[0].card, count: 1 };
    const range = episodeRange(group.map((g) => g.item));
    return {
      card: {
        ...group[0].card,
        key: sealed(`episodes\n${day}`, 16),
        detail: [`${group.length} episodes`, range].filter(Boolean).join(" · "),
        poster: group.find((g) => g.card.poster)?.card.poster ?? null,
      },
      count: group.length,
    };
  });

  const row = (types: MediaSource[], counted: { card: MediaCard; count: number }[]): MediaRow => {
    const fs = of(types);
    return {
      cards: counted.slice(0, MEDIA_ROW_CAP).map((c) => c.card),
      more: counted.slice(MEDIA_ROW_CAP).reduce((n, c) => n + c.count, 0),
      fed: fs.length > 0,
      unread: counted.length === 0 && fs.some((f) => r.feeds[f.id]?.ok === false),
    };
  };
  // Coming soon: the films with a release still to come, from the site's
  // today on, that Radarr doesn't have yet (any Radarr: an HD copy is one
  // to watch already). By the next of their releases, saying every way it
  // comes out that day ("In cinemas and digital"): one already out, as a
  // digital release yesterday ahead of the disc, is no news (#840's
  // try-out).
  const today = Date.parse(`${dayKeyAt(now, zone)}T00:00:00Z`);
  const films = coming(["radarr"]).flatMap((c): Coming[] => {
    const ahead = c.releases.filter((rel) => rel.at >= today);
    if (c.hasFile || ahead.length === 0) return [];
    const next = Math.min(...ahead.map((rel) => rel.at));
    const release = RELEASE_KINDS.filter((kind) => ahead.some((rel) => rel.kind === kind && rel.at === next));
    return [{ ...c, card: { ...c.card, at: next, allDay: true, release } }];
  });

  const one = (card: MediaCard) => ({ card, count: 1 });
  return {
    recent: row(["plex", "jellyfin"], recent.map(one)),
    episodes: row(["sonarr"], episodes),
    movies: row(["radarr"], films.sort(soonest).map((c) => one(c.card))),
  };
}

// The page, read through the cache. `zone` is the site's time zone.
export async function readMediaPage(media: MediaSettings, integrations: readonly Integration[], opts: { zone?: string } = {}): Promise<MediaPage> {
  const feeds = mediaFeeds(media, integrations);
  return mediaRows(feeds, await reading(feeds), Date.now(), opts.zone);
}

// --- Posters ---

// The poster a token stands for, while the integration it came from still
// feeds the page and still lists it; else null.
export async function posterRef(media: MediaSettings, integrations: readonly Integration[], token: string): Promise<{ feed: MediaFeed; ref: PosterRef } | null> {
  if (!POSTER_TOKEN.test(token)) return null;
  const feeds = mediaFeeds(media, integrations);
  if (feeds.length === 0) return null;
  const ref = (await reading(feeds)).posters.get(token);
  const feed = ref ? feeds.find((f) => f.id === ref.integration && f.type === ref.type) : undefined;
  return ref && feed ? { feed, ref } : null;
}

// The Media page's poster size: twice what a card shows on a phone.
export const POSTER_SIZE = { width: 240, height: 360 };

// The posters fetched lately, by token, so a page opened by many doesn't
// fetch each poster from its server for each of them. Bounded by count
// and by bytes; the oldest go first.
const POSTER_CACHE_MS = 6 * 3_600_000;
const POSTER_CACHE_BYTES = 24 * 1024 * 1024;
type HeldPoster = { at: number; type: string; body: Uint8Array<ArrayBuffer> };
const posterCache = globalSingleton<Map<string, HeldPoster>>("__ctrlcenterMediaPosters", () => new Map());

function hold(token: string, poster: HeldPoster) {
  posterCache.delete(token);
  posterCache.set(token, poster);
  let bytes = 0;
  for (const p of posterCache.values()) bytes += p.body.byteLength;
  for (const [k, p] of posterCache) {
    if (bytes <= POSTER_CACHE_BYTES) break;
    posterCache.delete(k);
    bytes -= p.body.byteLength;
  }
}

// For the tests: forget what's held.
export function forgetMedia(): void {
  posterCache.clear();
  readings.deleteWhere(() => true);
}

// The poster's bytes, from the cache or from its integration.
export async function fetchPoster(token: string, feed: MediaFeed, ref: PosterRef): Promise<{ type: string; body: Uint8Array<ArrayBuffer> }> {
  const held = posterCache.get(token);
  if (held && Date.now() - held.at < POSTER_CACHE_MS) return held;
  const { url, apiKey } = resolveIntegration(feed);
  const cfg = { url, apiKey };
  let image: { type: string; body: Uint8Array<ArrayBuffer> };
  switch (feed.type) {
    case "plex":
      if (!ARTWORK_PATH.test(ref.ref)) throw new Error("not artwork");
      image = await plexImage(cfg, ref.ref, POSTER_SIZE);
      break;
    case "jellyfin":
      image = await jellyfinImage(cfg, ref.ref, POSTER_SIZE);
      break;
    case "sonarr":
    case "radarr":
      image = await arrPoster(feed.type, cfg, ref.ref);
      break;
  }
  hold(token, { at: Date.now(), ...image });
  return image;
}
