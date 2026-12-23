import { describe, it, expect } from "vitest";
import { countries } from "./holiday-rules/holidays";
import { HOLIDAY_COUNTRIES, HOLIDAY_COUNTRY_IDS, holidayCountryName } from "./holiday-countries";
import { hasHolidays, holidaysBetween } from "./holidays";

const names = (country: string, from: string, to: string) => holidaysBetween(country, from, to).map((h) => `${h.date} ${h.name}`);

describe("public holidays (#839)", () => {
  it("offers exactly the countries the rules cover", () => {
    expect([...HOLIDAY_COUNTRY_IDS].sort()).toEqual(countries.map((c) => c.code).sort());
    for (const c of HOLIDAY_COUNTRIES) expect(hasHolidays(c.id)).toBe(true);
    expect(holidayCountryName("uk")).toBe("United Kingdom");
    expect(holidayCountryName("xx")).toBe("");
  });

  it("gives the United States' federal holidays, as OPM lists 2026's", () => {
    expect(names("us", "2026-01-01", "2026-12-31")).toEqual([
      "2026-01-01 New Year's Day",
      "2026-01-19 Martin Luther King Jr. Day",
      "2026-02-16 Presidents' Day",
      "2026-05-25 Memorial Day",
      "2026-06-19 Juneteenth",
      // The Fourth is a Saturday in 2026: the day off is the Friday.
      "2026-07-03 Independence Day (observed)",
      "2026-07-04 Independence Day",
      "2026-09-07 Labor Day",
      "2026-10-12 Columbus Day",
      "2026-11-11 Veterans Day",
      "2026-11-26 Thanksgiving",
      "2026-12-25 Christmas Day",
    ]);
  });

  it("gives the United Kingdom's bank holidays, as GOV.UK lists 2026's for England and Wales", () => {
    expect(names("uk", "2026-01-01", "2026-12-31")).toEqual([
      "2026-01-01 New Year's Day",
      "2026-04-03 Good Friday",
      "2026-04-06 Easter Monday",
      "2026-05-04 Early May bank holiday",
      "2026-05-25 Spring bank holiday",
      "2026-08-31 Summer bank holiday",
      "2026-12-25 Christmas Day",
      // Boxing Day is a Saturday in 2026: the Monday stands in.
      "2026-12-26 Boxing Day",
      "2026-12-28 Boxing Day (substitute day)",
    ]);
  });

  it("leaves out observances and what only part of a country keeps", () => {
    const us = names("us", "2026-01-01", "2026-12-31").join("\n");
    expect(us).not.toMatch(/Halloween|Mother's Day|Black Friday/);
    const uk = names("uk", "2026-01-01", "2026-12-31").join("\n");
    expect(uk).not.toMatch(/St Andrew|Boyne|2nd January/);
  });

  it("reads a range across the new year, both ends included", () => {
    expect(names("us", "2026-12-25", "2027-01-01")).toEqual(["2026-12-25 Christmas Day", "2027-01-01 New Year's Day"]);
    expect(names("ie", "2027-03-17", "2027-03-17")).toEqual(["2027-03-17 St Patrick's Day"]);
  });

  it("gives every country a New Year's Day and a Christmas Day", () => {
    for (const { id } of HOLIDAY_COUNTRIES) {
      const year = holidaysBetween(id, "2027-01-01", "2027-12-31").map((h) => h.name);
      expect(year, id).toContain("New Year's Day");
      expect(year, id).toContain("Christmas Day");
      expect(year.length, id).toBeGreaterThan(7);
    }
  });

  it("has nothing for a country without rules, or a range it can't read", () => {
    expect(holidaysBetween("", "2026-01-01", "2026-12-31")).toEqual([]);
    expect(holidaysBetween("de", "2026-01-01", "2026-12-31")).toEqual([]);
    expect(holidaysBetween("us", "2027-01-01", "2026-01-01")).toEqual([]);
    expect(holidaysBetween("us", "nonsense", "2026-01-01")).toEqual([]);
    expect(holidaysBetween("us", "2000-01-01", "2090-01-01")).toEqual([]);
  });
});
