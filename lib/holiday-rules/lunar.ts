// From holiday-rules 0.1.0 (MIT, Copyright (c) 2026 comficker; the licence is
// beside this file), brought in from the published package rather than
// depended on (#1201).
//
// The Chinese lunar calendar, computed from the sun and the moon instead of
// read from Intl: browsers' ICU data disagree by a day when a new moon falls
// near midnight in China (Lunar New Year 2027 is one such case).
//
// Rules of the modern calendar, in the calendar's own time zone:
// - a month starts on the day of the new moon;
// - the month holding the December solstice is month 11;
// - when 13 new moons start between two such month 11s, the first month with
//   no principal solar term (sun at a multiple of 30 degrees) is the leap month.
// The same rules at UTC+7 give the Vietnamese calendar and at UTC+9 the Korean
// one, which now and then start a month a day apart from China's (UTC+8).
//
// Astronomy: Jean Meeus, Astronomical Algorithms (ch. 25 sun, ch. 49 moon).
// Accurate to a few minutes, which is plenty for a date.
export interface LunarDate {
    year: number;
    month: number;
    leap: boolean;
    day: number;
}
const DAY = 86400000;
const rad = Math.PI / 180;
const jdToMs = (jd: number) => (jd - 2440587.5) * DAY;
/** Instant (ms) of new moon number k counted from January 2000 (Meeus ch. 49, main terms). */
function newMoon(k: number): number {
    const T = k / 1236.85;
    let jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T ** 2 - 0.00000015 * T ** 3 + 0.00000000073 * T ** 4;
    const E = 1 - 0.002516 * T - 0.0000074 * T ** 2;
    const M = (2.5534 + 29.1053567 * k - 0.0000014 * T ** 2) * rad;
    const Mp = (201.5643 + 385.81693528 * k + 0.0107582 * T ** 2) * rad;
    const F = (160.7108 + 390.67050284 * k - 0.0016118 * T ** 2) * rad;
    const O = (124.7746 - 1.56375588 * k + 0.0020672 * T ** 2) * rad;
    const sin = Math.sin;
    jde +=
        -0.4072 * sin(Mp) + 0.17241 * E * sin(M) + 0.01608 * sin(2 * Mp) + 0.01039 * sin(2 * F)
            + 0.00739 * E * sin(Mp - M) - 0.00514 * E * sin(Mp + M) + 0.00208 * E * E * sin(2 * M)
            - 0.00111 * sin(Mp - 2 * F) - 0.00057 * sin(Mp + 2 * F) + 0.00056 * E * sin(2 * Mp + M)
            - 0.00042 * sin(3 * Mp) + 0.00042 * E * sin(M + 2 * F) + 0.00038 * E * sin(M - 2 * F)
            - 0.00024 * E * sin(2 * Mp - M) - 0.00017 * sin(O) - 0.00007 * sin(Mp + 2 * M)
            + 0.00004 * sin(2 * Mp - 2 * F) + 0.00004 * sin(3 * M) + 0.00003 * sin(Mp + M - 2 * F)
            + 0.00003 * sin(2 * Mp + 2 * F) - 0.00003 * sin(Mp + M + 2 * F) + 0.00003 * sin(Mp - M + 2 * F)
            - 0.00002 * sin(Mp - M - 2 * F) - 0.00002 * sin(3 * Mp + M) + 0.00002 * sin(4 * Mp);
    // JDE is Terrestrial Time; minus ~69 s for UT.
    return jdToMs(jde - 69 / 86400);
}
/** New moons (ms) between two instants, in time order. */
function newMoons(from: number, to: number): number[] {
    const out: number[] = [];
    const d = new Date(from);
    const yearFrac = d.getUTCFullYear() + d.getUTCMonth() / 12;
    for (let k = Math.floor((yearFrac - 2000) * 12.3685) - 1;; k++) {
        const t = newMoon(k);
        if (t > to)
            return out;
        if (t >= from)
            out.push(t);
    }
}
/** Local day number (days since 1970-01-01) at UTC+tz. */
const cday = (ms: number, tz: number) => Math.floor((ms + tz * 3600000) / DAY);
/** Apparent solar longitude in degrees (Meeus ch. 25, ~0.01 degree). */
function sunLon(ms: number): number {
    const T = (ms / DAY + 2440587.5 - 2451545) / 36525;
    const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * rad;
    const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M) + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
    const om = (125.04 - 1934.136 * T) * rad;
    return (((L0 + C - 0.00569 - 0.00478 * Math.sin(om)) % 360) + 360) % 360;
}
/** Instant the sun reaches longitude deg, searching near approxMs. */
function termAt(deg: number, approxMs: number): number {
    let t = approxMs;
    for (let i = 0; i < 8; i++) {
        const d = ((deg - sunLon(t) + 540) % 360) - 180;
        t += (d / 360) * 365.2422 * DAY;
    }
    return t;
}
const solstice = (y: number, tz: number) => cday(termAt(270, Date.UTC(y, 11, 21)), tz);
type Month = { start: number; month: number; leap: boolean; year: number };
const suiCache = new Map<string, Month[]>();
/** Months from the month 11 before the solstice of y-1 to the one before the solstice of y. */
function sui(y: number, tz: number): Month[] {
    const hit = suiCache.get(`${tz}:${y}`);
    if (hit)
        return hit;
    const nm = newMoons(Date.UTC(y - 1, 9, 1), Date.UTC(y + 1, 1, 1)).map((t) => cday(t, tz));
    const ws0 = solstice(y - 1, tz);
    const ws1 = solstice(y, tz);
    const a = nm.filter((d) => d <= ws0).at(-1)!;
    const b = nm.filter((d) => d <= ws1).at(-1)!;
    const starts = nm.filter((d) => d >= a && d <= b);
    const n = starts.length - 1;
    // Principal terms (multiples of 30 degrees) between the two solstices.
    const terms: number[] = [];
    for (let k = 0, t = termAt(270, Date.UTC(y - 1, 11, 21)); k <= 12; k++) {
        terms.push(cday(t, tz));
        t = termAt((270 + 30 * (k + 1)) % 360, t + 30.44 * DAY);
    }
    let leapDone = n !== 13;
    let num = 11;
    const out: Month[] = [];
    for (let i = 0; i < n; i++) {
        const s = starts[i], e = starts[i + 1];
        const hasTerm = terms.some((d) => d >= s && d < e);
        let leap = false;
        if (!leapDone && !hasTerm && i > 0) {
            leap = true;
            leapDone = true;
        }
        else if (i > 0)
            num = (num % 12) + 1;
        out.push({ start: s, month: num, leap, year: 0 });
    }
    // Year label: the Gregorian year in which that lunar year's month 1 starts.
    for (const m of out)
        m.year = m.month >= 11 && !out.some((x) => x.month === 1 && x.start < m.start) ? y - 1 : y;
    suiCache.set(`${tz}:${y}`, out);
    return out;
}
/** Lunar date of an ISO date. tz is the calendar's UTC offset: China 8, Vietnam 7, Korea 9. */
export function lunarDate(iso: string, tz = 8): LunarDate {
    const d = Math.floor(Date.parse(iso + 'T00:00:00Z') / DAY);
    const y = new Date(d * DAY).getUTCFullYear();
    const months = [...sui(y, tz), ...sui(y + 1, tz)];
    let m = months[0];
    for (const x of months)
        if (x.start <= d)
            m = x;
    if (months[0].start > d)
        for (const x of sui(y - 1, tz))
            if (x.start <= d)
                m = x;
    return { year: m.year, month: m.month, leap: m.leap, day: d - m.start + 1 };
}
/** Lunar New Year (month 1, day 1) of a Gregorian year: China at UTC+8,
 *  Vietnam's Tet at UTC+7, Korea's Seollal at UTC+9. */
export function lunarNewYear(year: number, tz = 8): string {
    for (let t = Date.UTC(year, 0, 19);; t += DAY) {
        const iso = new Date(t).toISOString().slice(0, 10);
        const l = lunarDate(iso, tz);
        if (l.month === 1 && l.day === 1 && !l.leap)
            return iso;
    }
}
