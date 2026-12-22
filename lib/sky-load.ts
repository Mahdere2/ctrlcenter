// Server-side: the sun, the moon and the holidays for a place (#1229), all
// worked out here with no request, for the calendar page and a board's card.
import { addDays, daysApart, dayBounds, type DayMoon, type DaySun } from "./calendar-page";
import { dayKeyAt } from "./calendar";
import { isValidTimeZone } from "./datetime";
import { holidaysBetween } from "./holidays";
import { moonOn, nextMoonPhase } from "./moon";
import { weatherPlace } from "./schema/widgets";
import { sunTimes } from "./solar";
import { SKY_HOLIDAYS, type NextMoon, type SkyData } from "./sky";
import type { Settings } from "./schema";

// The sun and the moon on each date from one to another, at a place. A
// moon's quarter is on the date it falls on by the place's clock.
export function sunAndMoon(from: string, to: string, place: { latitude: number; longitude: number }, zone: string): { sun: Record<string, DaySun>; moon: Record<string, DayMoon> } {
  const sun: Record<string, DaySun> = {};
  const moon: Record<string, DayMoon> = {};
  for (let i = 0, days = daysApart(from, to); i <= days; i++) {
    const day = addDays(from, i);
    const [y, m, d] = day.split("-").map(Number);
    const times = sunTimes(y, m, d, place.latitude, place.longitude);
    sun[day] = times.kind === "normal" ? [times.sunrise, times.sunset] : times.day ? "up" : "down";
    const { phase, lit } = moonOn(...dayBounds(day, zone));
    moon[day] = [phase, lit];
  }
  return { sun, moon };
}

// The clock of the site's place: its forecast's, where there's one, else the
// site's. A new install's place is Washington and its zone UTC: the sun there
// rises at seven by the place's clock, not at noon by the site's.
export function placeZoneOf(siteZone: string, forecastZone?: string | null): string {
  if (forecastZone && isValidTimeZone(forecastZone)) return forecastZone;
  return isValidTimeZone(siteZone) ? siteZone : "UTC";
}

// What a card is drawn from, at `now`: the day before to two after, for a
// reader's own day, and the holidays of the year ahead.
export function readSky(settings: Pick<Settings, "weather" | "timezone" | "calendarPage">, now: number, forecastZone?: string | null): SkyData {
  const { weather } = settings;
  const placeZone = placeZoneOf(settings.timezone, forecastZone);
  const today = dayKeyAt(now, placeZone);
  const from = addDays(today, -1);
  const moons: NextMoon[] = (["Full moon", "New moon"] as const).flatMap((name) => {
    const quarter = name === "Full moon" ? 2 : 0;
    const first = nextMoonPhase(now, quarter);
    // Past the moment itself, to the next.
    return [first, nextMoonPhase(first + 86_400_000, quarter)].map((at) => ({ name, at }));
  });
  return {
    // "Chicago", of "Chicago, Illinois, US", as the city search names it.
    place: weatherPlace(weather).split(",")[0].trim(),
    placeZone,
    southern: weather.latitude < 0,
    ...sunAndMoon(from, addDays(today, 2), weather, placeZone),
    moons: moons.sort((a, b) => a.at - b.at),
    holidays: holidaysBetween(settings.calendarPage.holidays, from, addDays(today, 370)).slice(0, SKY_HOLIDAYS * 2 + 1),
  };
}
