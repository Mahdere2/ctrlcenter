// The moon's phase for an instant or a day (#839), worked out here with no
// request: the calendar page shows it on its dates. The Astronomical
// Almanac's low-precision series for the moon's and the sun's longitude,
// good to about a third of a degree, which puts a quarter or a full moon
// within the hour: plenty to say which day it falls on. Pure, so the server
// and the page read it the same.

const RAD = Math.PI / 180;
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const CENTURY_MS = 36525 * 86_400_000;

const turn = (deg: number) => ((deg % 360) + 360) % 360;
const sin = (deg: number) => Math.sin(deg * RAD);

// How far the moon is ahead of the sun along the ecliptic, in degrees: 0 at
// the new moon, 90 at the first quarter, 180 when it's full, 270 at the
// last quarter.
export function moonElongation(ms: number): number {
  const t = (ms - J2000_MS) / CENTURY_MS;
  const moon =
    218.32 +
    481267.881 * t +
    6.29 * sin(135.0 + 477198.87 * t) -
    1.27 * sin(259.3 - 413335.36 * t) +
    0.66 * sin(235.7 + 890534.22 * t) +
    0.21 * sin(269.9 + 954397.74 * t) -
    0.19 * sin(357.5 + 35999.05 * t) -
    0.11 * sin(186.5 + 966404.03 * t);
  const g = 357.528 + 35999.05 * t;
  const sun = 280.46 + 36000.771 * t + 1.915 * sin(g) + 0.02 * sin(2 * g);
  return turn(moon - sun);
}

// The lit share of the moon's face, 0 to 1.
export function moonIllumination(ms: number): number {
  return (1 - Math.cos(moonElongation(ms) * RAD)) / 2;
}

export const MOON_PHASES = [
  "New moon",
  "Waxing crescent",
  "First quarter",
  "Waxing gibbous",
  "Full moon",
  "Waning gibbous",
  "Last quarter",
  "Waning crescent",
] as const;
export type MoonPhase = (typeof MOON_PHASES)[number];

export type MoonDay = {
  // An index into MOON_PHASES. The four named moments (new, first quarter,
  // full, last quarter: the even ones) are given only to the day they fall
  // on; every other day is the stretch it's in.
  phase: number;
  // The lit share at the middle of the day, 0 to 100.
  lit: number;
};

// The moon on a day that runs from `start` to `end` (a day in some zone, so
// 23 to 25 hours). A named moment belongs to the day the elongation passes
// its angle in.
export function moonOn(start: number, end: number): MoonDay {
  const a = moonElongation(start);
  const b = moonElongation(end);
  const lit = Math.round(moonIllumination((start + end) / 2) * 100);
  // The moon gains about 12 degrees a day, so from `a` it reaches `b`
  // without a full turn; a named angle in between is passed that day.
  const span = turn(b - a);
  for (const quarter of [0, 1, 2, 3]) {
    const to = turn(quarter * 90 - a);
    if (to < span) return { phase: quarter * 2, lit };
  }
  return { phase: Math.floor(a / 90) * 2 + 1, lit };
}

// When the moon next reaches a named moment after `from`: `quarter` 0 for
// new, 1 the first quarter, 2 full, 3 the last quarter. Stepped by the hour
// and then halved down to the minute.
export function nextMoonPhase(from: number, quarter: 0 | 1 | 2 | 3): number {
  const HOUR = 3_600_000;
  const behind = (ms: number) => turn(quarter * 90 - moonElongation(ms));
  let t = from;
  // At most a synodic month of hours.
  for (let i = 0; i < 31 * 24; i++) {
    if (behind(t + HOUR) > behind(t)) break;
    t += HOUR;
  }
  let lo = t;
  let hi = t + HOUR;
  while (hi - lo > 60_000) {
    const mid = (lo + hi) / 2;
    if (behind(mid) > behind(lo)) hi = mid;
    else lo = mid;
  }
  return Math.round(hi);
}
