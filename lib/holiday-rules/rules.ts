// From holiday-rules 0.1.0 (MIT, Copyright (c) 2026 comficker; the licence is
// beside this file), brought in from the published package rather than
// depended on (#1201).
//
// Date rules: a small JSON shape that describes when a holiday falls, and the
// code that turns a rule into an ISO date for any year. Pure, UTC, no Date
// objects leak out: every date is a 'YYYY-MM-DD' string.
import { lunarNewYear } from './lunar';
const pad = (n: number) => String(n).padStart(2, '0');
/** Month is 1-12, weekday 0 = Sunday ... 6 = Saturday, n = 1-5 or -1 for the last. */
export type DateRule = ({
    fixed: [month: number, day: number];
} | {
    nth: [month: number, weekday: number, n: number];
} | {
    easter: number;
} | {
    before: [month: number, day: number, weekday: number];
} | {
    table: Record<string, string>;
} | {
    lunarNewYear: number;
}) & {
    offset?: number;
    roll?: 'nextWeekday';
    ifWeekday?: number;
    else?: DateRule;
};
/** ISO date from a year, a 0-based month and a day (days past the month end roll over). */
export const isoOf = (y: number, m: number, d: number): string => {
    const t = new Date(Date.UTC(y, m, d));
    return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
};
/** Weekday of an ISO date, 0 = Sunday. */
export const dowOf = (iso: string): number => new Date(iso + 'T00:00:00Z').getUTCDay();
/** An ISO date n days later (or earlier, for negative n). */
export const addDays = (iso: string, n: number): string => {
    const t = new Date(iso + 'T00:00:00Z');
    t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
};
const dow = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).getUTCDay();
/** n-th weekday (0 = Sunday) of a 0-based month; n = -1 for the last one. */
export function nthWeekday(y: number, m: number, weekday: number, n: number): string {
    if (n > 0)
        return isoOf(y, m, ((weekday - dow(y, m, 1) + 7) % 7) + 1 + (n - 1) * 7);
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return isoOf(y, m, last - ((dow(y, m, last) - weekday + 7) % 7));
}
/** Western (Gregorian) Easter Sunday, by the anonymous Gregorian algorithm. */
export function easter(y: number): string {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    return isoOf(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
}
/** The date a rule gives in a year, or null when it has none (a gap in a `table`). */
export function resolveRule(r: DateRule, y: number): string | null {
    let s: string | null;
    if ('fixed' in r)
        s = isoOf(y, r.fixed[0] - 1, r.fixed[1]);
    else if ('nth' in r)
        s = nthWeekday(y, r.nth[0] - 1, r.nth[1], r.nth[2]);
    else if ('easter' in r)
        s = addDays(easter(y), r.easter);
    else if ('before' in r) {
        const [m, d, wd] = r.before;
        s = addDays(isoOf(y, m - 1, d), -(((dow(y, m - 1, d) - wd + 7) % 7) || 7));
    }
    else if ('lunarNewYear' in r)
        s = lunarNewYear(y, r.lunarNewYear);
    else
        s = r.table[String(y)] ?? null;
    if (!s)
        return null;
    if (r.ifWeekday !== undefined && dowOf(s) !== r.ifWeekday)
        return r.else ? resolveRule(r.else, y) : null;
    if (r.offset)
        s = addDays(s, r.offset);
    if (r.roll === 'nextWeekday')
        while (dowOf(s) === 0 || dowOf(s) === 6)
            s = addDays(s, 1);
    return s;
}
