"use client";

import { formatDay, weekOf } from "@/lib/calendar-page";
import { DayForecast, EntryRow, MoonMark, shownOnly, sunTimes, useCalendar } from "./parts";

// The week (#839): its seven days side by side on a wide screen, one under
// another on a narrow one. Each has all that's on it, its forecast where
// the forecast reaches, the moon at its quarters and the sun's times.
export default function WeekView({ day }: { day: string }) {
  const { data, byDay, today, hiding } = useCalendar();
  return (
    <ol className="grid gap-3 xl:grid-cols-7">
      {weekOf(day).map((d) => {
        const entries = byDay.get(d) ?? [];
        const isToday = d === today;
        const times = sunTimes(data, d);
        return (
          <li key={d} aria-current={isToday ? "date" : undefined} className="glass-card flex min-w-0 flex-col gap-2 p-3 xl:min-h-[18rem]" suppressHydrationWarning>
            <div className="flex items-center justify-between gap-2 px-2">
              <h3 data-day-heading={d} tabIndex={-1} className="flex items-center gap-2 text-sm font-semibold" suppressHydrationWarning>
                <span className="text-ink-60">{formatDay(d, { weekday: "short" })}</span>{" "}
                <span
                  suppressHydrationWarning
                  className={`flex h-8 min-w-8 items-center justify-center rounded-full px-1 text-base tabular-nums ${
                    isToday ? "bg-[color:var(--accent-from)] text-[color:var(--accent-fg)]" : ""
                  }`}
                >
                  {Number(d.slice(8))}
                </span>
                <span className="sr-only">
                  {" "}
                  {formatDay(d, { month: "long" })}
                  {isToday ? ", today" : ""}
                </span>
              </h3>
              <span className="flex min-w-0 items-center gap-2 text-xs">
                <MoonMark day={d} />
                {/* The low, too, where a day has the page's width. */}
                <DayForecast day={d} low className="xl:hidden" />
                <DayForecast day={d} className="max-xl:hidden" />
              </span>
            </div>
            {entries.length > 0 ? (
              <ul className="flex flex-1 flex-col">
                {entries.map((e) => (
                  <li key={e.id}>
                    <EntryRow entry={e} day={d} narrow />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex-1 px-2 text-sm text-ink-55">Nothing on{shownOnly(hiding)}.</p>
            )}
            {/* Said in full: "Sun 7:10 AM" under a day reads as Sunday. */}
            {times && (
              <p className="flex flex-wrap gap-x-2 px-2 text-xs tabular-nums text-ink-55">
                <span className="whitespace-nowrap">Sunrise {times.rise}</span>
                <span className="whitespace-nowrap">
                  <span className="sr-only">, </span>Sunset {times.set}
                </span>
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
