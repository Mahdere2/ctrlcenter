import { SiteLink } from "./SiteHref";
import AgendaList from "./AgendaList";
import { MiniMonth } from "./CalendarMonth";
import SectionTitle from "./SectionTitle";
import type { CalendarEvent } from "@/lib/calendar";

// Home-page calendar section. Uses the shared SectionTitle so its heading reads
// the same as the other dashboard sections (important when half-width). Defaults
// to the upcoming-events agenda; with view="month" it shows a compact month grid
// whose card links to /calendar. When the calendar is enabled it renders an empty
// state (so it stays discoverable) unless `hideWhenEmpty` is set, in which case an
// empty feed renders nothing; a disabled calendar always renders nothing.
// A calendar whose feed couldn't be read, without its address (#954).
const UNREADABLE = "This calendar couldn't be read just now.";

export default function CalendarWidget({
  events,
  now,
  enabled,
  view = "agenda",
  hideWhenEmpty = false,
  showTitle = true,
  unreadable = false,
}: {
  events: CalendarEvent[];
  // Its feed couldn't be read (#954): said in place of "No upcoming
  // events", which a quiet week keeps.
  unreadable?: boolean;
  now: number;
  enabled: boolean;
  view?: "agenda" | "month";
  hideWhenEmpty?: boolean;
  // Show the section heading; the layout editor's per-widget label toggle turns
  // it off. Hiding it also drops the "View calendar" action that lives in it.
  showTitle?: boolean;
}) {
  if (!enabled) return null;
  if (hideWhenEmpty && events.length === 0) return null;

  if (view === "month") {
    return (
      <section>
        {showTitle && <SectionTitle>Calendar</SectionTitle>}
        <SiteLink
          href="/calendar"
          className="glass-card block p-6 transition-colors hover:bg-fg/[0.03]"
        >
          <MiniMonth events={events} now={now} />
          {unreadable && <p className="mt-3 text-xs text-ink-60">{UNREADABLE}</p>}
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
              className="inline-flex items-center text-xs text-ink-45 transition-colors hover:text-ink-80 max-md:min-h-11 max-md:text-sm"
            >
              View calendar
            </SiteLink>
          }
        >
          Upcoming
        </SectionTitle>
      )}
      <div className="glass-card p-6">
        {events.length > 0 ? (
          <AgendaList events={events} now={now} />
        ) : (
          <p className="text-sm text-ink-45">{unreadable ? UNREADABLE : "No upcoming events."}</p>
        )}
      </div>
    </section>
  );
}
