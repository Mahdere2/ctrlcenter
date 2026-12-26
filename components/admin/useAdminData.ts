"use client";

import { useCallback, useRef, useState } from "react";
import type { AppItem, BookmarkItem, ThemeEntryConfig } from "@/lib/schema";
import { diffGallery } from "@/lib/theme-patch";
import { saveThemes } from "./settingsApi";
import type { SaveState } from "./useAutosave";

// The apps and bookmarks, held once for the whole admin like the groups
// (useGroups), so a change made on one page is what every other page shows
// (#317): Apps and Bookmarks edit them, and the settings pages read them for
// the groups' usage counts, the apps filter's tags and the monitored apps.
export function useItems(initialApps: AppItem[], initialBookmarks: BookmarkItem[]) {
  const [apps, setApps] = useState(initialApps);
  const [bookmarks, setBookmarks] = useState(initialBookmarks);
  return { apps, setApps, bookmarks, setBookmarks };
}

export type ItemsState = ReturnType<typeof useItems>;

// The theme gallery (#334), edited on Themes and read by the theme pickers
// on Site look and the boards: the stored entries in order (see
// resolveThemeGallery for how they become packs).
//
// `commit` is the one way to change it (#587): the list shown changes at
// once, and what differs from the last list stored is sent (#1346), one save
// after another so an older one can never land over a newer. It resolves when
// that change is stored and rejects with the API's message, and says what it
// was and became, for the site's own copy of a theme it wears (storeGallery);
// either way `save` says how the last one went, for the page's heading. Held
// by the admin frame, so a save still finishes, and a failure is still on
// show, after the Themes page is left.
//
// A change that isn't stored stays on the page and goes out with the next,
// unless it's given an `undo` (#1268): a copy that couldn't be saved stood in
// the gallery, and each further try stored one more. An `undo` that has
// nothing to give back leaves it as it is.
type Undo = (list: ThemeEntryConfig[]) => ThemeEntryConfig[] | null;
export type GalleryChange = { before: ThemeEntryConfig[]; after: ThemeEntryConfig[] };

export function useThemeGallery(initial: ThemeEntryConfig[]) {
  const [entries, setEntries] = useState<ThemeEntryConfig[]>(initial);
  const [save, setSave] = useState<{ status: SaveState; error: string | null }>({ status: "idle", error: null });
  const latest = useRef(initial);
  // As last stored: what a failed save held goes out with the next.
  const saved = useRef(initial);
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  const commit = useCallback(
    (change: (list: ThemeEntryConfig[]) => ThemeEntryConfig[], opts?: { keepalive?: boolean; undo?: Undo }): Promise<GalleryChange> => {
      const before = latest.current;
      const next = change(before);
      latest.current = next;
      setEntries(next);
      setSave({ status: "saving", error: null });
      // Whatever is latest when this save's turn comes is what goes out.
      const run = chain.current
        .catch(() => undefined)
        .then(async () => {
          const sent = latest.current;
          const was = saved.current;
          const patch = diffGallery(was, sent);
          if (patch) await saveThemes(patch, opts);
          saved.current = sent;
          // What the server followed: with an earlier edit in it whose own
          // save failed, not only this one.
          return { before: was, after: sent };
        });
      chain.current = run;
      return run.then(
        (stored) => {
          if (chain.current === run) setSave({ status: "saved", error: null });
          return stored;
        },
        (e: unknown) => {
          const message = e instanceof Error ? e.message : "Try again in a moment.";
          const undone = opts?.undo?.(latest.current) ?? null;
          if (undone) {
            // As it was, where nothing has changed since: the same list, not one like it.
            latest.current = latest.current === next ? before : undone;
            setEntries(latest.current);
          }
          // With it taken back there may be nothing left unsaved.
          const waiting = !undone || diffGallery(saved.current, latest.current) !== null;
          if (chain.current === run) setSave(waiting ? { status: "error", error: message } : { status: "idle", error: null });
          throw new Error(message);
        }
      );
    },
    []
  );

  // The gallery as last changed, for what runs once a change is stored.
  const stored = useCallback(() => latest.current, []);

  return { entries, commit, save, stored };
}

export type ThemeGalleryState = ReturnType<typeof useThemeGallery>;
