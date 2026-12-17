// The calendar page's own settings (#839): what it shows beside the
// calendars on the boards. Its feeds are still the Calendar widgets
// (lib/schema/widgets.ts), and what Sonarr and Radarr have coming goes by
// the one setting for showing the household what the integrations know
// (`settings.media`, lib/schema/media.ts, #840): there's no second one here.
import { z } from "zod";
import { patchOf } from "./input";
import { HOLIDAY_COUNTRY_IDS } from "../holiday-countries";

export const calendarPageSchema = z.object({
  // Public holidays on their dates, worked out on the server (lib/holidays.ts):
  // a country's code, or "" for none.
  holidays: z.enum(["", ...HOLIDAY_COUNTRY_IDS]).catch("").default(""),
});
export type CalendarPageSettings = z.infer<typeof calendarPageSchema>;

export const calendarPageUpdateSchema = patchOf(calendarPageSchema);
