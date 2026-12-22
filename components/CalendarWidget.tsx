import { SiteLink } from "./SiteHref";
import AgendaList from "./AgendaList";
import CalendarWeek from "./CalendarWeek";
import { MiniMonth } from "./CalendarMonth";
import SectionTitle from "./SectionTitle";
import { missingWords, type CalendarEntry, type CalendarSource } from "@/lib/calendar-page";

// A calendar on a board: what's next on it, with what its settings show
// beside it (#1224). A list where the card is narrow and the next seven days,
// a column each, where it's wide; or, with view="month", a compact month that
// links to /calendar. Its heading is the calendar's own name, when an admin
// gave it one. With nothing on it says so, unless `hideWhenEmpty` leaves it
// out; a disabled calendar always renders nothing.

// A calendar whose feed couldn't be read, without its address (#954).
const UNREADABLE = "This calendar couldn't be read just now.";

export default function CalendarWidget({
  title = "",
  entries,
  sources = [],
  now,
  enabled,
  view = "agenda",
  count = 5,
  hideWhenEmpty = false,
  showTitle = true,
  unreadable = false,
}: {
  // What the calendar is called, "" when it hasn't been.
  title?: string;
  entries: CalendarEntry[];
  // Where they come from: the calendar, then what's shown beside it. One of
  // those that couldn't be read, or hasn't answered yet, is said.
  sources?: CalendarSource[];
  // Its feed couldn't be read (#954): said in place of "No upcoming
  // events", which a quiet week keeps.
  unreadable?: boolean;
  now: number;
  enabled: boolean;
  view?: "agenda" | "month";
  // How many it lists.
  count?: number;
  hideWhenEmpty?: boolean;
  // Show the section heading; the layout editor's per-widget label toggle turns
  // it off. Hiding it also drops the "View calendar" action that lives in it.
  showTitle?: boolean;
}) {
  if (!enabled) return null;
  if (hideWhenEmpty && entries.length === 0) return null;
  const missing = [unreadable ? UNREADABLE : null, missingWords(sources)].filter(Boolean).join(" ");

  if (view === "month") {
    return (
      <section>
        {showTitle && <SectionTitle>{title || "Calendar"}</SectionTitle>}
        <SiteLink
          href="/calendar"
          className="glass-card block p-6 transition-colors hover:bg-fg/[0.03]"
        >
          <MiniMonth entries={entries} sources={sources} now={now} />
          {missing && <p className="mt-3 text-xs text-ink-60">{missing}</p>}
        </SiteLink>
      </section>
    );
  }

  return (
    <section>
      {showTitle && (
        <SectionTitle
          action={
            // A finger's 44px on a phone (#819: 16px of 12px text).
            <SiteLink
              href="/calendar"
              className="inline-flex shrink-0 items-center text-xs text-ink-45 transition-colors hover:text-ink-80 max-md:min-h-11 max-md:text-sm"
            >
              View calendar
            </SiteLink>
          }
        >
          {title || "Upcoming"}
        </SectionTitle>
      )}
      <div className="glass-card @container p-6">
        {/* By the card's own width, so the board editor shows what the board
            will, whatever width it's dragged to. */}
        <div className="@2xl:hidden">
          <AgendaList entries={entries} sources={sources} now={now} count={count} quiet={!missing} />
        </div>
        <div className="hidden @2xl:block">
          <CalendarWeek entries={entries} sources={sources} now={now} count={count} quiet={!missing} />
        </div>
        {missing && <p className={`text-sm text-ink-60 ${entries.length > 0 ? "mt-4" : ""}`}>{missing}</p>}
      </div>
    </section>
  );
}
