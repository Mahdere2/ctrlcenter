import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import type { StatusAnnouncement } from "@/lib/schema";

// The status page's announcements, in the visitor's own zone, named where
// it isn't the site's (#747).
const locale = vi.hoisted(() => ({ value: { timezone: "America/Chicago", zoneTag: "" } }));
vi.mock("./PrefsProvider", () => ({ useLocalePrefs: () => locale.value }));

const { default: StatusAnnouncements } = await import("./StatusAnnouncements");
const { instantLabel, rangeLabel } = await import("./StatusTimeline");

const NOW = Date.parse("2026-07-10T12:00:00Z");
const windowed: StatusAnnouncement = {
  id: "a",
  kind: "maintenance",
  title: "NAS firmware",
  body: "",
  startsAt: "2026-07-11T13:00:00Z",
  endsAt: "2026-07-11T15:00:00Z",
  apps: [],
};

beforeEach(() => vi.useFakeTimers({ now: NOW, toFake: ["Date"] }));
afterEach(() => vi.useRealTimers());

describe("StatusAnnouncements", () => {
  it("words a window in the visitor's zone, with no name in the site's own", () => {
    render(<StatusAnnouncements announcements={[windowed]} />);
    expect(screen.getByText("Sat, Jul 11, 8:00 – 10:00 AM")).toBeTruthy();
  });

  it("names the visitor's zone where it isn't the site's", () => {
    locale.value = { timezone: "Europe/Berlin", zoneTag: "Berlin" };
    render(<StatusAnnouncements announcements={[windowed]} />);
    expect(screen.getByText("Sat, Jul 11, 3:00 – 5:00 PM Berlin")).toBeTruthy();
    locale.value = { timezone: "America/Chicago", zoneTag: "" };
  });
});

describe("instantLabel", () => {
  it("names the zone after the time where it's given one (#747)", () => {
    const at = Date.parse("2026-07-04T22:04:00Z");
    expect(instantLabel(at, "America/Chicago")).toBe("Jul 4, 5:04 PM");
    expect(instantLabel(at, "Europe/Berlin", "Berlin")).toBe("Jul 5, 12:04 AM Berlin");
    // An unreadable zone reads as UTC, as before.
    expect(instantLabel(at, "Not/AZone")).toBe("Jul 4, 10:04 PM");
  });
});

describe("rangeLabel", () => {
  // The day was said twice: "Dec 22, 21:35 – Dec 22, 22:01" (#1260).
  it("says a day once when both ends are on it, and both when they aren't", () => {
    const from = Date.parse("2026-12-22T21:35:00Z");
    expect(rangeLabel(from, from + 26 * 60_000, "UTC", "", "24h")).toBe("Dec 22, 21:35 – 22:01");
    expect(rangeLabel(from, from + 26 * 60_000, "UTC")).toBe("Dec 22, 9:35 – 10:01 PM");
    expect(rangeLabel(from, from + 180 * 60_000, "UTC", "", "24h")).toBe("Dec 22, 21:35 – Dec 23, 00:35");
    // The same evening is past midnight in Berlin.
    expect(rangeLabel(from, from + 180 * 60_000, "Europe/Berlin", "Berlin", "24h")).toBe("Dec 22, 22:35 – Dec 23, 01:35 Berlin");
  });
});
