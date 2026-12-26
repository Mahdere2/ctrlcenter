// From holiday-rules 0.1.0 (MIT, Copyright (c) 2026 comficker; the licence is
// beside this file), brought in from the published package rather than
// depended on (#1201).
//
// Holidays per country. The rules are data (countries.json); this file
// turns them into dates for any year, including the day off you actually get
// when a holiday lands on a weekend.
import { addDays, dowOf, isoOf, resolveRule, type DateRule } from './rules';
import data from './countries.json';

export type HolidayKind = 'public' | 'observance';
/**
 * How a holiday that falls on a weekend is given as a day off:
 * us = Saturday -> Friday before, Sunday -> Monday after;
 * za = Sunday -> Monday;
 * substitute = to the next weekday not already a holiday, worked out together
 * for all holidays with the same `group` (Christmas + Boxing Day).
 */
export type ObserveRule = 'us' | 'za' | 'substitute';
export interface HolidayRule {
    name: string;
    kind: HolidayKind;
    when: DateRule;
    /** Regional note ("Scotland", "most states"): the day is not off everywhere. */
    note?: string;
    observe?: ObserveRule;
    group?: string;
}
export interface Country {
    code: string;
    name: string;
    /** First day of the week on local calendars: 0 = Sunday, 1 = Monday. */
    weekStart: 0 | 1;
    /** Where the rules come from. */
    source: {
        label: string;
        url: string;
    };
    /** Label for a moved day off: "substitute day", "observed"... */
    substituteLabel?: string;
    holidays: HolidayRule[];
}
export interface Holiday {
    date: string;
    name: string;
    kind: HolidayKind;
    /** For an observed / substitute day: the date of the holiday itself. */
    observedFor?: string;
    note?: string;
}
export interface HolidayOptions {
    /** Include observances (Mother's Day, Halloween...) and not only days off. Default true. */
    observances?: boolean;
    /** Include public holidays that are regional only (they carry a `note`). Default true. */
    regional?: boolean;
}
export const countries = data.countries as unknown as readonly Country[];
export const getCountry = (code: string): Country | undefined => countries.find((c) => c.code === code.toLowerCase());
function at(r: HolidayRule, y: number): Holiday | null {
    const date = resolveRule(r.when, y);
    return date ? { date, name: r.name, kind: r.kind, ...(r.note && { note: r.note }) } : null;
}
function usObserved(h: Holiday): Holiday[] {
    const wd = dowOf(h.date);
    if (wd !== 0 && wd !== 6)
        return [h];
    return [h, { date: addDays(h.date, wd === 6 ? -1 : 1), name: `${h.name} (observed)`, kind: 'public', observedFor: h.date }];
}
function zaObserved(h: Holiday): Holiday[] {
    if (dowOf(h.date) !== 0)
        return [h];
    return [h, { date: addDays(h.date, 1), name: `${h.name} (observed)`, kind: 'public', observedFor: h.date }];
}
/** A weekend holiday moves to the next weekday that is not already a holiday
 *  (Christmas + Boxing Day on Saturday + Sunday -> Monday + Tuesday). */
function substitute(list: Holiday[], label: string): Holiday[] {
    const taken = new Set(list.map((h) => h.date));
    const out = [...list];
    for (const h of [...list].sort((a, b) => a.date.localeCompare(b.date))) {
        const wd = dowOf(h.date);
        if (wd !== 0 && wd !== 6)
            continue;
        let d = addDays(h.date, wd === 6 ? 2 : 1);
        while (taken.has(d) || dowOf(d) === 0 || dowOf(d) === 6)
            d = addDays(d, 1);
        taken.add(d);
        out.push({ date: d, name: `${h.name} (${label})`, kind: 'public', observedFor: h.date, ...(h.note && { note: h.note }) });
    }
    return out;
}
/** Everything a country's rules give for a year; may spill into the years around it. */
function rawHolidays(c: Country, y: number): Holiday[] {
    const out: Holiday[] = [];
    const groups = new Set<string>();
    for (const r of c.holidays) {
        if (r.observe === 'substitute') {
            const g = r.group ?? r.name;
            if (groups.has(g))
                continue;
            groups.add(g);
            const items = c.holidays.filter((x) => x.observe === 'substitute' && (x.group ?? x.name) === g);
            out.push(...substitute(items.map((x) => at(x, y)).filter((h): h is Holiday => !!h), c.substituteLabel ?? 'substitute day'));
            continue;
        }
        const h = at(r, y);
        if (!h)
            continue;
        if (r.observe === 'us') {
            out.push(...usObserved(h));
            // New Year's Day on a Saturday is observed on Friday, December 31 of the year before.
            const next = at(r, y + 1);
            if (next)
                out.push(...usObserved(next).filter((x) => x.observedFor && x.date.startsWith(`${y}-`)));
        }
        else if (r.observe === 'za')
            out.push(...zaObserved(h));
        else
            out.push(h);
    }
    return out;
}
/** All holidays of a country in a year, sorted by date (days off first on a shared date). */
export function holidays(code: string, year: number, opts: HolidayOptions = {}): Holiday[] {
    const c = getCountry(code);
    if (!c)
        throw new Error(`Unknown country code: ${code}. Known: ${countries.map((x) => x.code).join(', ')}`);
    const { observances = true, regional = true } = opts;
    return rawHolidays(c, year)
        .filter((h) => h.date.startsWith(`${year}-`))
        .filter((h) => observances || h.kind === 'public')
        .filter((h) => regional || !(h.kind === 'public' && h.note))
        .sort((a, b) => a.date.localeCompare(b.date) || (a.kind === b.kind ? 0 : a.kind === 'public' ? -1 : 1));
}
/** Days off (national public holidays and their observed days) of a year. */
export const daysOff = (code: string, year: number): Holiday[] => holidays(code, year, { observances: false, regional: false });
/** The holidays on one date (empty when none). */
export function holidaysOn(code: string, date: string): Holiday[] {
    return holidays(code, Number(date.slice(0, 4))).filter((h) => h.date === date);
}
/** True when a date is a national day off (weekends not counted). */
export const isDayOff = (code: string, date: string): boolean => daysOff(code, Number(date.slice(0, 4))).some((h) => h.date === date);
/** Monday-Friday days in a month that are not national days off. month is 1-12. */
export function workdays(code: string, year: number, month: number): number {
    const off = new Set(daysOff(code, year).map((h) => h.date));
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    let n = 0;
    for (let d = 1; d <= days; d++) {
        const iso = isoOf(year, month - 1, d);
        const wd = dowOf(iso);
        if (wd !== 0 && wd !== 6 && !off.has(iso))
            n++;
    }
    return n;
}
