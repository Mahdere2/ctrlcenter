// The countries the calendar page has public holidays for (#839), by the
// code `settings.calendarPage.holidays` holds. Apart from lib/holidays.ts, which
// works the dates out, so the settings' schema and the admin's form don't
// carry the rules into the browser. lib/holidays.test.ts holds this list to
// what the rules cover.
export const HOLIDAY_COUNTRIES = [
  { id: "au", name: "Australia" },
  { id: "ca", name: "Canada" },
  { id: "ie", name: "Ireland" },
  { id: "nz", name: "New Zealand" },
  { id: "za", name: "South Africa" },
  { id: "uk", name: "United Kingdom" },
  { id: "us", name: "United States" },
] as const;

export type HolidayCountry = (typeof HOLIDAY_COUNTRIES)[number]["id"];
export const HOLIDAY_COUNTRY_IDS = HOLIDAY_COUNTRIES.map((c) => c.id) as [HolidayCountry, ...HolidayCountry[]];

export const holidayCountryName = (id: string): string => HOLIDAY_COUNTRIES.find((c) => c.id === id)?.name ?? "";
