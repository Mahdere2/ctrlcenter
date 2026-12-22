import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import CalendarWidget from "./CalendarWidget";
import AgendaList from "./AgendaList";
import CalendarWeek from "./CalendarWeek";
import { SOURCE_COLORS, type CalendarEntry, type CalendarSource } from "@/lib/calendar-page";

vi.mock("./PrefsProvider", () => ({ useLocalePrefs: () => ({ timezone: "UTC", units: "imperial", zoneTag: "" }) }));

// A Tuesday, noon.
const NOW = Date.parse("2026-12-22T12:00:00Z");
const HOUR = 3_600_000;
const own: CalendarSource = { id: "calendar", kind: "feed", label: "Calendar", color: 1 };
const holidays: CalendarSource = { id: "holidays", kind: "holidays", label: "Holidays", color: SOURCE_COLORS.holidays };
const timed = (id: string, title: string, start: string, over: Partial<CalendarEntry> = {}): CalendarEntry => ({ id, source: "calendar", title, start: Date.parse(start), allDay: false, ...over });
const holiday: CalendarEntry = { id: "h0", source: "holidays", title: "Christmas Day", start: Date.parse("2026-12-25T00:00:00Z"), allDay: true, detail: "Public holiday, United States" };

describe("the calendar card", () => {
  // #954: a feed that couldn't be read read as a quiet week.
  it("says a calendar couldn't be read, and keeps No upcoming events for a quiet week", () => {
    const { unmount } = render(<CalendarWidget entries={[]} now={NOW} enabled unreadable />);
    screen.getByText("This calendar couldn't be read just now.");
    expect(screen.queryByText("No upcoming events.")).toBeNull();
    unmount();
    render(<CalendarWidget entries={[]} now={NOW} enabled />);
    // The narrow card's and the wide one's; its width shows one.
    expect(screen.getAllByText("No upcoming events.")).toHaveLength(2);
  });

  it("is headed with the calendar's name, or Upcoming without one", () => {
    const { rerender } = render(<CalendarWidget title="Family" entries={[]} now={NOW} enabled />);
    screen.getByRole("heading", { name: "Family" });
    rerender(<CalendarWidget entries={[]} now={NOW} enabled />);
    screen.getByRole("heading", { name: "Upcoming" });
    rerender(<CalendarWidget title="Family" entries={[]} now={NOW} enabled view="month" />);
    screen.getByRole("heading", { name: "Family" });
    rerender(<CalendarWidget entries={[]} now={NOW} enabled view="month" />);
    screen.getByRole("heading", { name: "Calendar" });
  });

  it("still shows what it could read beside a calendar it couldn't, and says so", () => {
    render(<CalendarWidget entries={[holiday]} sources={[own, holidays, { id: "episodes", kind: "episodes", label: "Episodes", color: 11, late: true }]} now={NOW} enabled unreadable />);
    expect(screen.getAllByText("Christmas Day").length).toBeGreaterThan(0);
    screen.getByText("This calendar couldn't be read just now. Still waiting for Episodes.");
    expect(screen.queryByText("No upcoming events.")).toBeNull();
  });
});

describe("the card's list", () => {
  it("lists the next few, what's beside the calendar among them, and leaves out what's over", () => {
    const entries = [
      timed("a", "Breakfast", "2026-12-22T08:00:00Z", { end: NOW - 3 * HOUR }),
      timed("b", "Dentist", "2026-12-23T15:00:00Z", { where: "High Street" }),
      holiday,
      timed("c", "Dinner", "2026-12-26T18:00:00Z"),
    ];
    render(<AgendaList entries={entries} sources={[own, holidays]} now={NOW} count={2} />);
    const items = screen.getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual(["Tomorrow3:00 PMDentistHigh Street", "Fri, Dec 25All dayChristmas DayPublic holiday, United States"]);
  });

  it("says nothing is upcoming when all it was sent is over", () => {
    render(<AgendaList entries={[timed("a", "Breakfast", "2026-12-22T08:00:00Z")]} sources={[own]} now={NOW} count={5} />);
    screen.getByText("No upcoming events.");
  });
});

describe("the card's week", () => {
  const days = () => within(screen.getAllByRole("list")[0]).getAllByRole("listitem").filter((li) => li.parentElement?.tagName === "OL");

  it("has a column for each of the seven days from today, four things to a day", () => {
    const busy = Array.from({ length: 6 }, (_, i) => timed(`b${i}`, `Call ${i}`, `2026-12-23T1${i}:00:00Z`));
    render(<CalendarWeek entries={[...busy, holiday]} sources={[own, holidays]} now={NOW} count={5} />);
    expect(days().map((d) => d.querySelector("p")?.textContent)).toEqual(["TodayDec 22", "WedDec 23", "ThuDec 24", "FriDec 25", "SatDec 26", "SunDec 27", "MonDec 28"]);
    const [, wednesday, , friday] = days();
    expect(within(wednesday).getAllByRole("listitem")).toHaveLength(4);
    within(wednesday).getByText("+2 more");
    // What takes the day says what it is, in place of a time.
    within(friday).getByText("Public holiday, United States");
  });

  it("says where something is", () => {
    render(<CalendarWeek entries={[timed("a", "Dentist", "2026-12-23T15:00:00Z", { where: "High Street" }), { ...holiday, detail: undefined, where: "Town hall" }]} sources={[own]} now={NOW} count={5} />);
    screen.getByText(/ · High Street$/);
    screen.getByText("Town hall");
  });

  it("lists what's next after the week where the week holds fewer than the card lists", () => {
    const entries = [timed("a", "Dentist", "2026-12-23T15:00:00Z"), timed("b", "Skating", "2027-01-03T15:00:00Z"), timed("c", "Term starts", "2027-01-05T08:00:00Z")];
    const { rerender } = render(<CalendarWeek entries={entries} sources={[own]} now={NOW} count={2} />);
    screen.getByText("Later");
    screen.getByText("Skating");
    screen.getByText("Sun, Jan 3");
    expect(screen.queryByText("Term starts")).toBeNull();
    rerender(<CalendarWeek entries={entries} sources={[own]} now={NOW} count={1} />);
    expect(screen.queryByText("Later")).toBeNull();
  });

  it("shows something lasting several days on each, and an announcement until it's taken down on today", () => {
    render(
      <CalendarWeek
        entries={[
          { id: "a", source: "calendar", title: "Away", start: Date.parse("2026-12-24T00:00:00Z"), end: Date.parse("2026-12-27T00:00:00Z"), allDay: true },
          timed("n", "Slow uploads", "2026-12-01T09:00:00Z", { untilRemoved: true, detail: "Incident" }),
        ]}
        sources={[own]}
        now={NOW}
        count={5}
      />
    );
    expect(days().map((d) => within(d).queryAllByRole("listitem").map((li) => li.querySelector("p")?.textContent))).toEqual([["Slow uploads"], [], ["Away"], ["Away"], ["Away"], [], []]);
  });
});
