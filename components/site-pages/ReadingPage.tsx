import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicConfig } from "@/lib/api-auth";
import { fetchFeeds } from "@/lib/feed";
import { pictureId } from "@/lib/feed-picture";
import { activeFeeds } from "@/lib/nav";
import { feedUrls } from "@/lib/schema";
import { READING_PER_FEED, READING_WAIT_MS, readingItems } from "@/lib/reading";
import { within } from "@/lib/widgets/load";
import ReadingList from "@/components/ReadingList";

// The reading page (#841), beside /weather and /calendar: every feed widget
// shown on a board this visitor can open, their stories together, newest
// first. A feed on a board closed to them is never read for them, and its
// stories and pictures never reach the page. `bar` is the site bar, or
// View as's (#948) with `pub` read as the member.
export default async function ReadingPage({ pub, bar }: { pub: PublicConfig; bar: ReactNode }) {
  const { config, viewer } = pub;
  const widgets = activeFeeds(config, viewer);
  const sources = await Promise.all(
    widgets.map(async (w) => {
      const answer = await within(fetchFeeds(feedUrls(w), READING_PER_FEED).catch(() => null), READING_WAIT_MS);
      return { id: w.id, title: w.title, feed: answer.late ? ("late" as const) : answer.value };
    })
  );
  const { feeds, items } = readingItems(
    sources,
    (widget, image) => `/api/feed/picture?feed=${encodeURIComponent(widget)}&p=${pictureId(image)}`
  );

  return (
    <>
      {bar}
      <main id="main-content" tabIndex={-1} className="mx-auto flex min-h-screen w-full max-w-8xl flex-col gap-8 px-6 pt-12 pb-24 sm:px-10 md:pt-7">
        <div>
          <h1 className="mt-3 text-3xl font-bold">Reading</h1>
        </div>

        {feeds.length === 0 ? (
          // Adding a feed is an admin's to do; anyone else is told only
          // that there's nothing here.
          <p className="text-ink-60">
            There&apos;s nothing to read here yet.
            {pub.isAdmin && (
              <>
                {" "}
                Put an RSS feed widget on a board, in{" "}
                <Link href="/admin/boards" className="underline hover:text-ink-80">
                  Boards &amp; widgets
                </Link>
                .
              </>
            )}
          </p>
        ) : (
          <ReadingList feeds={feeds} items={items} />
        )}
      </main>
    </>
  );
}
