"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { ChipToggles } from "./ChipGroup";
import FeedDate from "./widgets/FeedDate";
import { useViewingAs } from "./SiteHref";
import { buttonClasses } from "@/lib/buttons";
import { forgetRead, parseRead, rememberRead, type ReadingFeed, type ReadingItem } from "@/lib/reading";

// The reading page's stories (#841): chips to pick feeds, each story with
// its summary and picture when the feed carries them, and what's been read
// dimmed. What's read is remembered on this device (localStorage), by the
// story's link; nothing about it reaches the server. Under View as (#786)
// it's neither person's: nothing is dimmed, and nothing can be marked.
//
// A story's text is the feed's, outside text: it's shown as text, never as
// HTML (lib/feed.ts makes it plain), and its picture comes through this
// server (/api/feed/picture), never from the feed's own host.

const READ_KEY = "ctrlcenter:reading:read";

// What's read, as an external store: the device's list, the same in every
// tab (the storage event), and nothing on the server's render. A browser
// that blocks site data reads as nothing read and remembers for the page.
const listeners = new Set<() => void>();
let fallback: string | null = null;
let cached: { raw: string | null; keys: string[] } = { raw: null, keys: [] };
const NONE: string[] = [];

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(READ_KEY);
  } catch {
    return fallback;
  }
}

function snapshot(): string[] {
  const raw = readRaw();
  if (raw !== cached.raw) cached = { raw, keys: parseRead(raw) };
  return cached.keys;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === READ_KEY || e.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function save(keys: string[]): void {
  const raw = JSON.stringify(keys);
  try {
    window.localStorage.setItem(READ_KEY, raw);
  } catch {
    fallback = raw;
  }
  for (const l of listeners) l();
}

function ReadGlyph({ read }: { read: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {read ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m8.5 12.5 2.5 2.5 4.5-5" />
        </>
      ) : (
        <circle cx="12" cy="12" r="9" />
      )}
    </svg>
  );
}

// A story's picture, or nothing once it won't load: under the story's
// words on a phone, as wide as they are, where beside them it left the
// headline a column a few words wide; beside them from sm up.
function Picture({ src, dim }: { src: string; dim: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a feed's picture through this server, not known at build time
    <img
      // One that failed before the page came to life fired its error with
      // nobody listening: it's found here, as the page does.
      ref={(img) => {
        if (img?.complete && img.naturalWidth === 0) setFailed(true);
      }}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`col-start-1 row-start-2 aspect-[2/1] w-full rounded-[var(--control-radius)] bg-fg/[0.06] object-cover sm:col-start-2 sm:row-start-1 sm:aspect-auto sm:h-24 sm:w-36 ${dim ? "opacity-50" : ""}`}
    />
  );
}

export default function ReadingList({ feeds, items }: { feeds: ReadingFeed[]; items: ReadingItem[] }) {
  const viewingAs = useViewingAs() !== null;
  const stored = useSyncExternalStore(subscribe, snapshot, () => NONE);
  const read = viewingAs ? NONE : stored;
  const readSet = useMemo(() => new Set(read), [read]);
  // No chip on means every feed.
  const [picked, setPicked] = useState<string[]>([]);
  // What was read before the last Mark all as read, to put back with Undo:
  // the button doesn't turn into its opposite under the pointer, where a
  // second press would have unmarked every story, those read one by one
  // before too (#841's try-out).
  const [before, setBefore] = useState<string[] | null>(null);
  const names = useMemo(() => new Map(feeds.map((f) => [f.id, f.name])), [feeds]);
  const shown = useMemo(
    () => (picked.length === 0 ? items : items.filter((i) => i.feeds.some((f) => picked.includes(f)))),
    [items, picked]
  );
  const allRead = shown.length > 0 && shown.every((i) => readSet.has(i.key));
  const late = feeds.filter((f) => f.state === "late");
  const unreadable = feeds.filter((f) => f.state === "unreadable");
  const mark = (keys: string[], on: boolean) => {
    if (viewingAs) return;
    setBefore(null);
    save(on ? rememberRead(snapshot(), keys) : forgetRead(snapshot(), keys));
  };
  const markAll = () => {
    if (viewingAs) return;
    const had = snapshot();
    save(rememberRead(had, shown.map((i) => i.key)));
    setBefore(had);
  };
  const undo = () => {
    if (viewingAs || before === null) return;
    save(before);
    setBefore(null);
  };

  return (
    <div className="flex w-full max-w-3xl flex-col gap-5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        {feeds.length > 1 ? (
          <ChipToggles
            label="Show only these feeds"
            size="sm"
            options={feeds.map((f) => ({ value: f.id, label: f.name }))}
            selected={picked}
            onChange={setPicked}
          />
        ) : (
          <span />
        )}
        {!viewingAs && before !== null ? (
          <button type="button" className={`${buttonClasses("ghost", "sm")} max-md:min-h-11`} onClick={undo}>
            Undo
          </button>
        ) : (
          shown.length > 0 &&
          !viewingAs &&
          !allRead && (
            <button type="button" className={`${buttonClasses("ghost", "sm")} max-md:min-h-11`} onClick={markAll}>
              Mark all as read
            </button>
          )
        )}
      </div>

      {(late.length > 0 || unreadable.length > 0) && (
        <div className="flex flex-col gap-1 text-sm text-ink-60">
          {late.map((f) => (
            <p key={f.id}>{`${f.name} is slow to answer. Reload the page in a moment to look again.`}</p>
          ))}
          {unreadable.map((f) => (
            <p key={f.id}>{`Can't read ${f.name} right now.`}</p>
          ))}
        </div>
      )}

      {shown.length === 0 ? (
        // Under a feed that's slow or can't be read, that line says it all.
        picked.length > 0 || (late.length === 0 && unreadable.length === 0) ? (
          <p className="text-ink-60">{picked.length > 0 ? "Nothing in these feeds yet." : "Nothing in the feeds yet."}</p>
        ) : null
      ) : (
        <ul className="glass-card divide-y divide-fg/10 px-4 sm:px-6" aria-label="Stories, newest first">
          {shown.map((item) => {
            const isRead = readSet.has(item.key);
            const from = item.feeds.map((f) => names.get(f) ?? "").filter(Boolean).join(", ");
            return (
              <li
                key={item.key}
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-x-4"
                data-read={isRead || undefined}
              >
                <div className="col-start-1 row-start-1 flex min-w-0 flex-col gap-1">
                  <h2 className={`text-base leading-snug break-words ${isRead ? "font-normal text-ink-55" : "font-semibold text-fg"}`}>
                    {item.url ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="hover:underline"
                        onClick={() => mark([item.key], true)}
                        onAuxClick={() => mark([item.key], true)}
                      >
                        {item.title}
                      </a>
                    ) : (
                      item.title
                    )}
                  </h2>
                  <p className="flex flex-wrap items-baseline gap-x-1.5 text-xs text-ink-50">
                    <span className="min-w-0 break-words">
                      {from}
                      {item.source && item.source !== from ? ` · ${item.source}` : ""}
                    </span>
                    {item.at != null && (
                      <>
                        <span aria-hidden>·</span>
                        <FeedDate ms={item.at} />
                      </>
                    )}
                  </p>
                  {item.summary && (
                    <p className={`line-clamp-3 text-sm leading-relaxed break-words ${isRead ? "text-ink-50" : "text-ink-70"}`}>{item.summary}</p>
                  )}
                </div>
                {item.picture && <Picture src={item.picture} dim={isRead} />}
                {!viewingAs && (
                  <button
                    type="button"
                    aria-pressed={isRead}
                    aria-label={`Read: ${item.title}`}
                    title={isRead ? "Mark as unread" : "Mark as read"}
                    onClick={() => mark([item.key], !isRead)}
                    className={`${buttonClasses("plain", "icon")} col-start-2 row-start-1 -mt-2.5 -mr-2 self-start sm:col-start-3 ${isRead ? "text-ink-60" : "text-ink-40"}`}
                  >
                    <ReadGlyph read={isRead} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
