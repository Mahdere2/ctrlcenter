"use client";

import { dayLength, formatDay, relativeDay } from "@/lib/calendar-page";
import { MOON_PHASES } from "@/lib/moon";
import MoonGlyph from "./MoonGlyph";
import { DayForecast, EntryRow, shownOnly, sunTimes, useCalendar } from "./parts";

// One day in full (#839), beside the month on a wide screen and under it on
// a phone: everything on it, with no cut, and that date's weather, sun and
// moon. A day with nothing on still has those.
export default function DayPanel({ day }: { day: string }) {
  const { data, byDay, today, hiding } = useCalendar();
  const entries = byDay.get(day) ?? [];
  const sun = data.sun[day];
  const times = sunTimes(data, day);
  const moon = data.moon[day];
  const beside = relativeDay(day, today);
  const near = beside === "Today" || beside === "Tomorrow" || beside === "Yesterday";

  return (
    <section aria-live="polite" className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <h3 data-day-heading={day} tabIndex={-1} className="text-base font-semibold" suppressHydrationWarning>
          {near && (
            <span className="block text-xs font-medium text-ink-60">
              {beside}
              <span className="sr-only">, </span>
            </span>
          )}
          {formatDay(day)}
        </h3>
        <DayForecast day={day} low className="pt-0.5 text-sm" />
      </div>

      {entries.length > 0 ? (
        <ul className="-mx-2 flex flex-col">
          {entries.map((e) => (
            <li key={e.id}>
              <EntryRow entry={e} day={day} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-60">Nothing on this day{shownOnly(hiding)}.</p>
      )}

      <dl className="flex flex-col gap-1.5 border-t border-fg/10 pt-3 text-xs text-ink-60">
        {sun && (
          <div className="flex items-baseline justify-between gap-3">
            {/* Not "Sun", which reads as Sunday. */}
            <dt>{times ? "Sunrise, sunset" : "Sun"}</dt>
            <dd className="text-right tabular-nums text-ink-80">{times ? `${times.rise} – ${times.set}` : dayLength(sun)}</dd>
          </div>
        )}
        {moon && (
          <div className="flex items-center justify-between gap-3">
            <dt>Moon</dt>
            <dd className="flex items-center gap-1.5 text-ink-80">
              <MoonGlyph phase={moon[0]} lit={moon[1]} southern={data.southern} size={14} />
              {MOON_PHASES[moon[0]]}, {moon[1]}%
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
