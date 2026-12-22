// A board's card for the sky and the days (#1229): sunrise, sunset and the
// day's length, the moon, and the next public holidays. What the calendar
// page's header has, for a board with no calendar on it. Worked out on the
// server (lib/sky-load.ts), which the page is sent only the answers of: not
// the site's coordinates, nor the holidays' rules. Pure, for the card, a
// kiosk's ambient view and tests.
import { daysApart, formatDay, relativeDay, type DayMoon, type DaySun } from "./calendar-page";
import { dayKeyAt } from "./calendar";
import type { Holiday } from "./holidays";
import type { SkyPart } from "./schema";

export type SkyData = {
  // The site's place by its name, and its clock.
  place: string;
  placeZone: string;
  southern: boolean;
  // On each date from the day before the server's to a few after: a reader's
  // day can be either side of it.
  sun: Record<string, DaySun>;
  moon: Record<string, DayMoon>;
  // The next full and new moons, two of each, in order.
  moons: NextMoon[];
  // The public holidays from the day before on, a few more than a card
  // lists. None without a country.
  holidays: Holiday[];
};
export type NextMoon = { name: "Full moon" | "New moon"; at: number };

// How many holidays a card lists.
export const SKY_HOLIDAYS = 3;

const PARTS = ["sun", "moon", "holidays"] as const satisfies readonly SkyPart[];
const NAMES: Record<SkyPart, string> = { sun: "Sun", moon: "moon", holidays: "holidays" };

// What a card goes by without a title of its own: what's on it.
export function skyTitle(parts: readonly SkyPart[]): string {
  const names = PARTS.filter((p) => parts.length === 0 || parts.includes(p)).map((p) => NAMES[p]);
  const said = names.length === 3 ? `${names[0]}, ${names[1]} & ${names[2]}` : names.join(" & ");
  return said.charAt(0).toUpperCase() + said.slice(1);
}

// The parts a card has something for: no holidays without a country.
export const skyShown = (sky: SkyData, parts: readonly SkyPart[]): SkyPart[] => PARTS.filter((p) => parts.includes(p) && (p !== "holidays" || sky.holidays.length > 0));

// The full or new moon to come, whichever is first, and its day: "tomorrow",
// "on Thursday, December 24". One that falls today is the phase the day
// already goes by, so it's the one after.
export function nextMoonWords(moons: readonly NextMoon[], today: string, zone: string): string {
  const next = moons.map((m) => ({ ...m, day: dayKeyAt(m.at, zone) })).find((m) => m.day > today);
  if (!next) return "";
  return `${next.name} ${relativeDay(next.day, today) === "Tomorrow" ? "tomorrow" : `on ${formatDay(next.day)}`}`;
}

// The holidays from today on, each with how many days off it is.
export function holidaysAhead(holidays: readonly Holiday[], today: string): (Holiday & { days: number })[] {
  return holidays
    .filter((h) => h.date >= today)
    .slice(0, SKY_HOLIDAYS)
    .map((h) => ({ ...h, days: daysApart(today, h.date) }));
}
