// Public holidays for the site's country (#839), on the calendar page's
// dates. Worked out here from rules, with no request, by the code and
// data of holiday-rules, kept in lib/holiday-rules (#1201): MIT-licensed, its
// rules included, taken from each government's own list (CLAUDE.md,
// "Third-party licences"). Server-side:
// the page is sent the days, never the rules.
//
// Only a country's national days off are given, with the day a weekend
// holiday is observed on: not what only a state, a province or a nation of
// it keeps, and not the observances (Mother's Day, Halloween) the library
// also knows.
import { daysOff, getCountry } from "./holiday-rules/holidays";
import { HOLIDAY_COUNTRIES } from "./holiday-countries";

// A holiday on its date, `YYYY-MM-DD`.
export type Holiday = { date: string; name: string };

// Whether there are rules for a country's code.
export function hasHolidays(country: string): boolean {
  return HOLIDAY_COUNTRIES.some((c) => c.id === country) && getCountry(country) !== undefined;
}

// A country's public holidays from one date to another, both included, in
// date order. None for a country there are no rules for, or a range that
// can't be read.
export function holidaysBetween(country: string, from: string, to: string): Holiday[] {
  if (!hasHolidays(country)) return [];
  const first = Number(from.slice(0, 4));
  const last = Number(to.slice(0, 4));
  if (!Number.isInteger(first) || !Number.isInteger(last) || last < first || last - first > 5) return [];
  const out: Holiday[] = [];
  for (let year = first; year <= last; year++) {
    try {
      for (const h of daysOff(country, year)) {
        if (h.date >= from && h.date <= to) out.push({ date: h.date, name: h.name });
      }
    } catch {
      // A year its rules can't work out is a year without holidays here.
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
