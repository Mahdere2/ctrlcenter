// The calendar page's own settings (#839): what it shows beside the
// calendars on the boards. Its feeds are still the Calendar widgets
// (lib/schema/widgets.ts).
import { z } from "zod";
import { secretFields } from "./meta";
import { patchOf } from "./input";
import { MAX_INTEGRATIONS } from "./integrations";
import { HOLIDAY_COUNTRY_IDS } from "../holiday-countries";

// Who sees what Sonarr and Radarr have coming (the terms agreed in #840,
// 2026-12-06): nobody until an admin turns it on, then signed-in people, or
// everyone who can open the site.
export const RELEASE_AUDIENCES = ["off", "members", "everyone"] as const;
export type ReleaseAudience = (typeof RELEASE_AUDIENCES)[number];

export const calendarReleasesSchema = z.object({
  show: z.enum(RELEASE_AUDIENCES).catch("off").default("off"),
  // The integrations that feed it, by id (`integrations` at the top of the
  // file): only Sonarr and Radarr are read, and only the ones named here.
  integrations: z.array(z.string().max(64)).max(MAX_INTEGRATIONS).catch([]).default([]),
});

export const calendarPageSchema = z.object({
  // Public holidays on their dates, worked out on the server (lib/holidays.ts):
  // a country's code, or "" for none.
  holidays: z.enum(["", ...HOLIDAY_COUNTRY_IDS]).catch("").default(""),
  // Which integrations are connected is the admin's alone (#300), so a
  // visitor's copy of the settings holds none of this: the page's loader
  // reads it on the server (lib/calendar-page-load.ts).
  releases: calendarReleasesSchema
    .default(calendarReleasesSchema.parse({}))
    .register(secretFields, { redact: "all" }),
});
export type CalendarPageSettings = z.infer<typeof calendarPageSchema>;

export const calendarPageUpdateSchema = patchOf(calendarPageSchema);
