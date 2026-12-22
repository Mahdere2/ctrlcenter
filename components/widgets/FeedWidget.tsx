import SectionTitle from "../SectionTitle";
import { SiteLink } from "../SiteHref";
import FeedDate from "./FeedDate";
import type { Feed } from "@/lib/feed";

// Home-page RSS/Atom feed section. Server-rendered (like CalendarWidget) with
// the items fetched in app/page.tsx; item text renders as plain React text and
// only http(s) links are ever linked (lib/feed.ts enforces both). Renders its
// empty/error state rather than nothing so a misconfigured feed stays
// discoverable; page.tsx passes null when the feature is off.

export default function FeedWidget({
  feed,
  titleOverride,
  showTitle = true,
  showSummaries = false,
  readingCard,
}: {
  feed: Feed | null;
  titleOverride: string;
  // Show the section heading; the layout editor's label toggle turns it off.
  // Hiding it also drops the link to the reading page that lives in it.
  showTitle?: boolean;
  // Render each item's snippet under its headline (Settings → RSS feed).
  showSummaries?: boolean;
  // This card's id, for its link to the reading page; null for a card kept
  // off that page.
  readingCard: string | null;
}) {
  const title = titleOverride.trim() || feed?.title.trim() || "Feed";
  return (
    <section>
      {showTitle && (
        <SectionTitle
          action={
            // To the reading page (#1147), open on this card's feeds, as
            // Upcoming's heading links to the calendar: whoever is shown
            // this card can open it. Not from a card with no story to read
            // more of. A finger's 44px on a phone (#819).
            readingCard !== null && feed !== null && feed.items.length > 0 ? (
              <SiteLink
                href={`/reading?card=${encodeURIComponent(readingCard)}`}
                className="inline-flex shrink-0 items-center text-xs text-ink-45 transition-colors hover:text-ink-80 max-md:min-h-11 max-md:text-sm"
              >
                More in Reading
              </SiteLink>
            ) : undefined
          }
        >
          {title}
        </SectionTitle>
      )}
      <div className="glass-card p-6">
        {feed && feed.items.length > 0 ? (
          <ul className="divide-y divide-fg/10">
            {feed.items.map((item, i) => {
              const row = (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-ink-80">
                      {item.title}
                    </span>
                    {showSummaries && item.summary && (
                      <span className="line-clamp-2 text-xs leading-snug text-ink-55">
                        {item.summary}
                      </span>
                    )}
                    {item.source && (
                      <span className="block truncate text-xs text-ink-40">
                        {item.source}
                      </span>
                    )}
                  </span>
                  {item.publishedAt != null && <FeedDate ms={item.publishedAt} />}
                </>
              );
              return (
                // On a phone the link is the whole row, a finger's 44px at
                // the least (#819: 20px, the title's line), with the row's
                // padding in it. An entry with no link keeps the padding.
                <li key={`${item.url}-${i}`} className={`py-2 first:pt-0 last:pb-0 ${item.url ? "max-md:py-0" : ""}`}>
                  {item.url ? (
                    <a
                      data-feed-item
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-baseline gap-3 transition-colors hover:text-fg max-md:min-h-11 max-md:items-center max-md:py-1"
                    >
                      {row}
                    </a>
                  ) : (
                    <span className="flex items-baseline gap-3">{row}</span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-ink-45">
            {/* A feed that answers with no entries was read (#883). */}
            {feed ? "Nothing in this feed yet." : "Couldn't load the feed right now."}
          </p>
        )}
      </div>
    </section>
  );
}
