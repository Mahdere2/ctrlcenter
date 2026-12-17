import { describe, it, expect } from "vitest";
import { MOON_PHASES, moonElongation, moonIllumination, moonOn, nextMoonPhase } from "./moon";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// Moments from published tables, in UTC.
const NEW_MOONS = ["2000-01-06T18:14Z", "2017-08-21T18:30Z", "2024-04-08T18:21Z"];
const FULL_MOONS = ["2000-01-21T04:40Z", "2024-01-25T17:54Z", "2025-03-14T06:55Z"];

// How far an angle is from another, the short way round.
const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

describe("the moon's phase (#839)", () => {
  it.each(NEW_MOONS)("is new at %s", (at) => {
    // Half a degree an hour: within a degree is within two hours.
    expect(apart(moonElongation(Date.parse(at)), 0)).toBeLessThan(1);
    expect(moonIllumination(Date.parse(at))).toBeLessThan(0.01);
  });

  it.each(FULL_MOONS)("is full at %s", (at) => {
    expect(apart(moonElongation(Date.parse(at)), 180)).toBeLessThan(1);
    expect(moonIllumination(Date.parse(at))).toBeGreaterThan(0.99);
  });

  it("gives a named moment to the day it falls on, and no other", () => {
    // The full moon of January 25, 2024, 17:54 UTC.
    const day = (iso: string) => moonOn(Date.parse(`${iso}T00:00Z`), Date.parse(`${iso}T00:00Z`) + DAY);
    expect(MOON_PHASES[day("2024-01-25").phase]).toBe("Full moon");
    expect(MOON_PHASES[day("2024-01-24").phase]).toBe("Waxing gibbous");
    expect(MOON_PHASES[day("2024-01-26").phase]).toBe("Waning gibbous");
    expect(day("2024-01-25").lit).toBe(100);
  });

  it("names each of a month's days, the four moments once each", () => {
    const start = Date.parse("2024-03-01T00:00Z");
    const names = Array.from({ length: 30 }, (_, i) => MOON_PHASES[moonOn(start + i * DAY, start + (i + 1) * DAY).phase]);
    for (const moment of ["New moon", "First quarter", "Full moon", "Last quarter"]) {
      expect(names.filter((n) => n === moment)).toHaveLength(1);
    }
    // In order: what follows a full moon wanes.
    expect(names[names.indexOf("Full moon") + 1]).toBe("Waning gibbous");
    expect(names[names.indexOf("New moon") + 1]).toBe("Waxing crescent");
  });

  it("finds the next full moon within the hour", () => {
    const next = nextMoonPhase(Date.parse("2024-01-10T00:00Z"), 2);
    expect(Math.abs(next - Date.parse("2024-01-25T17:54Z"))).toBeLessThan(HOUR);
    // And the one after it, asked from just past it.
    const after = nextMoonPhase(next + HOUR, 2);
    expect(Math.abs(after - Date.parse("2024-02-24T12:30Z"))).toBeLessThan(HOUR);
  });

  it("finds the next new moon within the hour", () => {
    const next = nextMoonPhase(Date.parse("2024-03-20T00:00Z"), 0);
    expect(Math.abs(next - Date.parse("2024-04-08T18:21Z"))).toBeLessThan(HOUR);
  });
});
