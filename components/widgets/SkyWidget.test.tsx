import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import SkyWidget from "./SkyWidget";
import type { SkyData } from "@/lib/sky";

const prefs = vi.hoisted(() => ({ timezone: "America/New_York" }));
vi.mock("../PrefsProvider", () => ({ useLocalePrefs: () => prefs }));

const NOW = Date.parse("2026-12-22T19:30:00Z");
const day = (iso: string): [number, number] => [Date.parse(`${iso}T12:23:00Z`), Date.parse(`${iso}T21:50:00Z`)];
const SKY: SkyData = {
  place: "Washington, DC",
  placeZone: "America/New_York",
  southern: false,
  sun: { "2026-12-22": day("2026-12-22"), "2026-12-23": day("2026-12-23") },
  moon: { "2026-12-22": [3, 97], "2026-12-23": [4, 100] },
  moons: [
    { name: "Full moon", at: Date.parse("2026-12-24T01:28:00Z") },
    { name: "New moon", at: Date.parse("2027-01-07T20:24:00Z") },
  ],
  holidays: [
    { date: "2026-12-25", name: "Christmas Day" },
    { date: "2027-01-01", name: "New Year's Day" },
    { date: "2027-01-18", name: "Martin Luther King Jr. Day" },
    { date: "2027-02-15", name: "Presidents' Day" },
  ],
};
const show = (over: Partial<Parameters<typeof SkyWidget>[0]> = {}) =>
  render(<SkyWidget sky={SKY} parts={["sun", "moon", "holidays"]} title="" initialNow={new Date(NOW).toISOString()} {...over} />);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  prefs.timezone = "America/New_York";
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("SkyWidget", () => {
  it("has the sun's times, the day's length, the moon and three holidays", () => {
    show();
    expect(screen.getByRole("heading", { name: "Sun, moon & holidays" })).toBeTruthy();
    expect(screen.getByText("Sunrise").nextSibling?.textContent).toBe("7:23 AM");
    expect(screen.getByText("Sunset").nextSibling?.textContent).toBe("4:50 PM");
    expect(screen.getByText("9 h 27 min of daylight")).toBeTruthy();
    expect(screen.getByText("Washington, DC")).toBeTruthy();
    expect(screen.getByText(/^Waxing gibbous/).textContent).toBe("Waxing gibbous, 97% lit");
    expect(screen.getByText("Full moon tomorrow")).toBeTruthy();
    const rows = within(screen.getByRole("list", { name: "Public holidays" })).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual(["Christmas DayFri, Dec 25in 3 days", "New Year's DayFri, Jan 1in 10 days", "Martin Luther King Jr. DayMon, Jan 18in 27 days"]);
  });

  it("goes by the reader's day and the place's clock, which it names", () => {
    prefs.timezone = "Asia/Tokyo";
    show();
    // Already tomorrow there: the full moon's own day, so the next is the new one.
    expect(screen.getByText(/^Full moon/).textContent).toBe("Full moon, 100% lit");
    expect(screen.getByText("New moon on Thursday, January 7")).toBeTruthy();
    expect(screen.getByText("Sunrise").nextSibling?.textContent).toBe("7:23 AM");
    expect(screen.getByText("Washington, DC, New York time")).toBeTruthy();
    expect(screen.getByText("in 2 days")).toBeTruthy();
  });

  it("has only what it's set to, under a heading that says so, or its own", () => {
    show({ parts: ["holidays"] });
    expect(screen.getByRole("heading", { name: "Holidays" })).toBeTruthy();
    expect(screen.queryByText("Sunrise")).toBeNull();
    cleanup();
    show({ sky: { ...SKY, holidays: [] } });
    expect(screen.getByRole("heading", { name: "Sun & moon" })).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
    cleanup();
    show({ title: "Outside" });
    expect(screen.getByRole("heading", { name: "Outside" })).toBeTruthy();
    cleanup();
    show({ showTitle: false });
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("says when the sun doesn't rise", () => {
    show({ sky: { ...SKY, sun: { "2026-12-22": "down" } } });
    expect(screen.getByText("The sun doesn't rise")).toBeTruthy();
    expect(screen.queryByText("Sunrise")).toBeNull();
  });
});
