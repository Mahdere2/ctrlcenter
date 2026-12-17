import Link from "next/link";
import type { ReactNode } from "react";
import type { MediaPage as MediaRows, MediaRow } from "@/lib/media";
import MediaShelf, { type ShelfKind } from "@/components/media/MediaShelf";

// The household's Media page (#840): what's new on the media servers and
// what's coming from the *arrs, for the people the admin chose. `rows` is
// null when the page is off, which only an admin is shown (anyone else is
// told it isn't there, by the route).
export default function MediaPage({ rows, isAdmin, bar }: { rows: MediaRows | null; isAdmin: boolean; bar: ReactNode }) {
  const shelves: { row: MediaRow; title: string; kind: ShelfKind; empty: string }[] = rows
    ? [
        { row: rows.recent, title: "Recently added", kind: "added", empty: "Nothing new yet." },
        { row: rows.episodes, title: "This week on TV", kind: "airs", empty: "No episodes this week." },
        { row: rows.movies, title: "Coming soon", kind: "out", empty: "No films on the way." },
      ]
    : [];
  const fed = shelves.filter((s) => s.row.fed);
  return (
    <>
      {bar}
      <main id="main-content" tabIndex={-1} className="mx-auto flex min-h-screen w-full max-w-8xl flex-col gap-10 px-6 pt-12 pb-24 sm:px-10 md:pt-7">
        <div>
          <h1 className="mt-3 text-3xl font-bold">Media</h1>
          {rows && fed.length > 0 && <p className="mt-1 text-ink-60">What&apos;s new to watch, and what&apos;s coming.</p>}
        </div>

        {!rows ? (
          // Only an admin gets here while it's off.
          <p className="text-ink-60">
            The Media page is off, so nobody else can open it. Turn it on, and choose who sees it, in{" "}
            <Link href="/admin/general#settings-card-media-page" className="underline hover:text-ink-80">
              Admin → General
            </Link>
            .
          </p>
        ) : fed.length === 0 ? (
          <p className="text-ink-60">
            Nothing feeds this page yet.
            {isAdmin && (
              <>
                {" "}
                Choose a Plex, Jellyfin, Sonarr or Radarr for it in{" "}
                <Link href="/admin/general#settings-card-media-page" className="underline hover:text-ink-80">
                  Admin → General
                </Link>
                .
              </>
            )}
          </p>
        ) : (
          fed.map((s) => (
            <MediaShelf key={s.kind} title={s.title} kind={s.kind} cards={s.row.cards} empty={s.row.unread ? "Can't be read just now. Try again later." : s.empty} />
          ))
        )}
      </main>
    </>
  );
}
