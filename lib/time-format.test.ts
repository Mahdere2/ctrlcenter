import { describe, expect, it } from "vitest";
import { timeOfDay, timeOpts, timeString, formatInZone } from "./datetime";
import { downSinceWords, formatBarLabel, formatSince, lastCheckedWords, sinceWhen } from "./status";
import { entryTimeOn, entryWhen } from "./calendar-page";
import { ambientWeek } from "./ambient";
import { announcementWindowLabel } from "./status-announcements";
import { formatClock, hourLabel } from "./weather";
import { quietWindowLabel } from "./quiet-hours";
import { dayAndTime, storyTime } from "./reading";
import { outageSpan } from "./alerts";
import { buildStatusFeed } from "./status-feed";
import { whenOf } from "./webhook-email";
import { sanitizePrefs } from "./prefs";
import { settleSettings, type UnreadEntry } from "./config/unread";
import { settingsSchema, widgetInstanceSchema } from "./schema";

// How times are written (#1225): "9:05 PM" as they always were, or "21:05",
// the same everywhere.
const at = (iso: string) => Date.parse(iso);
const NOW = at("2026-07-08T18:00:00Z");
const plain = (s: string) => s.replace(/\u00a0/g, " ");

describe("a time of day in each clock", () => {
  it("is 12-hour unless it's asked for as 24", () => {
    const time = (iso: string, format?: "12h" | "24h") => formatInZone(new Date(iso), "UTC", timeOpts(format));
    expect([time("2026-07-07T21:05Z"), time("2026-07-07T00:05Z"), time("2026-07-07T12:05Z")]).toEqual(["9:05 PM", "12:05 AM", "12:05 PM"]);
    // Midnight is 00:05, never 24:05.
    expect([time("2026-07-07T21:05Z", "24h"), time("2026-07-07T00:05Z", "24h"), time("2026-07-07T09:05Z", "24h")]).toEqual(["21:05", "00:05", "09:05"]);
  });

  it("is the same from an hour and a minute", () => {
    for (const [h, m] of [[0, 0], [9, 5], [12, 0], [12, 30], [23, 59]] as const) {
      for (const format of ["12h", "24h"] as const) {
        expect(timeOfDay(h, m, format)).toBe(formatInZone(new Date(Date.UTC(2026, 6, 7, h, m)), "UTC", timeOpts(format)));
      }
    }
  });

  it("has its seconds, or leaves them out", () => {
    const date = new Date("2026-07-07T21:05:07Z");
    expect(timeString(date, "UTC")).toBe("9:05:07 PM");
    expect(timeString(date, "UTC", "12h", false)).toBe("9:05 PM");
    expect(timeString(date, "UTC", "24h")).toBe("21:05:07");
    expect(timeString(date, "UTC", "24h", false)).toBe("21:05");
  });
});

describe("everything that says a time, on a 24-hour clock", () => {
  const evening = { start: at("2026-07-08T19:30:00Z"), end: at("2026-07-08T21:00:00Z"), allDay: false };
  const said: Record<string, string> = {
    "a status bar": formatBarLabel("2026-07-07T17:06", "UTC", undefined, "", undefined, "24h"),
    "a bar of twelve hours": formatBarLabel("2026-07-07T17:06", "UTC", 12 * 3_600_000, "", undefined, "24h"),
    "where the history starts": formatSince(at("2026-07-08T17:04:00Z"), "UTC", "h1", "", "24h"),
    "since when": sinceWhen(at("2026-07-06T21:05:00Z"), NOW, "UTC", {}, "24h"),
    "down since": downSinceWords(at("2026-07-08T13:05:00Z"), NOW, "UTC", "24h"),
    "last checked": lastCheckedWords(at("2026-07-08T13:05:00Z"), NOW, "UTC", "24h"),
    "an entry": entryTimeOn(evening, "2026-07-08", "UTC", "24h"),
    "an entry in full": entryWhen(evening, "UTC", "24h"),
    "an announcement": announcementWindowLabel({ startsAt: "2026-07-09T21:00:00Z", endsAt: "2026-07-09T23:30:00Z" }, "scheduled", "UTC", "24h"),
    "the sun": formatClock("2026-07-08T20:41", "24h"),
    "an hour of weather": hourLabel("2026-07-08T18:00", "24h"),
    "quiet hours": quietWindowLabel({ start: "23:00", end: "07:30" }, "24h"),
    "a story": storyTime({ at: at("2026-07-08T14:14:00Z") }, NOW, "UTC", "24h"),
    "a story's day": dayAndTime(at("2026-07-07T14:14:00Z"), NOW, "UTC", "24h"),
    "an outage": outageSpan(at("2026-07-08T13:05:00Z"), at("2026-07-08T14:20:00Z"), "UTC", "24h"),
    "the status feed": buildStatusFeed({
      title: "Home",
      origin: "http://home.test",
      now: NOW,
      outages: [],
      announcements: [{ id: "a", kind: "maintenance", title: "New disks", body: "", startsAt: "2026-07-09T21:00:00Z", endsAt: "", apps: [] }],
      announcementsUpdated: NOW,
      timeFormat: "24h",
    }),
  };

  it("has no AM or PM", () => {
    for (const [what, words] of Object.entries(said)) {
      expect(words, what).toMatch(/\d\d:\d\d/);
      expect(words, what).not.toMatch(/\d\s?(AM|PM)\b/i);
    }
  });

  it("reads as it would be written by hand", () => {
    expect(plain(said["since when"])).toBe("Monday 21:05");
    expect(said["an entry"]).toBe("19:30");
    expect(said["quiet hours"]).toBe("23:00–07:30");
    expect(said["an hour of weather"]).toBe("18:00");
    expect(said["a story's day"]).toBe("yesterday at 14:14");
    expect(said["an outage"]).toBe("from 13:05 to 14:20");
  });

  it("holds on a kiosk's week, whose 12-hour times leave out an even hour's minutes", () => {
    const events = [{ summary: "Dinner", ...evening, start: at("2026-07-08T19:00:00Z") }];
    const time = (format?: "24h") => JSON.stringify(ambientWeek(events, NOW, "UTC", format)[0]);
    expect(plain(time())).toMatch(/7 PM/);
    expect(time("24h")).toMatch(/19:00/);
    expect(time("24h")).not.toMatch(/PM/);
  });

  it("holds in what's sent", () => {
    const ctx = { at: at("2026-07-08T21:05:00Z"), timeZone: "UTC", siteTitle: "Home", timeFormat: "12h" as const };
    expect(whenOf(ctx).local).toMatch(/9:05\sPM/);
    expect(whenOf({ ...ctx, timeFormat: "24h" }).local).toMatch(/21:05/);
    expect(whenOf({ ...ctx, timeFormat: "24h" }).local).not.toMatch(/PM/);
  });
});

describe("what's stored", () => {
  it("is 12 hours for a site saved before it, and says so of one that isn't a clock", () => {
    expect(settingsSchema.parse({}).timeFormat).toBe("12h");
    expect(settingsSchema.parse({ timeFormat: "24h" }).timeFormat).toBe("24h");
    const unread: UnreadEntry[] = [];
    const { settings } = settleSettings({ settings: { title: "Home", timeFormat: 24 } }, unread) as { settings: unknown };
    expect(settingsSchema.parse(settings).timeFormat).toBe("12h");
    expect(unread.map((u) => u.what).join()).toContain("timeFormat");
  });

  it("is a visitor's own only when it's one of the two", () => {
    expect(sanitizePrefs({ timeFormat: "24h" })).toEqual({ timeFormat: "24h" });
    expect(sanitizePrefs({ timeFormat: "military" })).toEqual({});
  });

  it("counts the seconds on a clock and a header card saved before the switch", () => {
    for (const type of ["clock", "headerCard"] as const) {
      expect(widgetInstanceSchema.parse({ id: type, type })).toMatchObject({ seconds: true });
      expect(widgetInstanceSchema.parse({ id: type, type, seconds: false })).toMatchObject({ seconds: false });
    }
  });
});
