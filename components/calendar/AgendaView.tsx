"use client";

import { useState } from "react";
import { formatDay, relativeDay } from "@/lib/calendar-page";
import { buttonClasses } from "@/lib/buttons";
import { DayForecast, EntryRow, MoonMark, useCalendar } from "./parts";

// How many days with something on the agenda lists, and how many more each
// press of Show more adds.
const AGENDA_DAYS = 14;

// The agenda (#839): what's on from a day onward, day by day, with each
// day's forecast where the forecast reaches. Today is always listed, with
// something on it or not, so the list starts from where the reader is.
export default function AgendaView({ from }: { from: string }) {
  const { data, byDay, today } = useCalendar();
  const [extra, setExtra] = useState(0);
  const withEntries = [...byDay.keys()].filter((d) => d >= from && d <= data.to).sort();
  const all = from <= today && !withEntries.includes(today) && today <= data.to ? [today, ...withEntries].sort() : withEntries;
  const days = all.slice(0, AGENDA_DAYS + extra);
  const left = all.length - days.length;

  if (all.length === 0) {
    return (
      <div className="glass-card p-6">
        <p className="text-sm text-ink-60" suppressHydrationWarning>
          Nothing on from {formatDay(from)} to {formatDay(data.to, { month: "long", day: "numeric" })}.
        </p>
      </div>
    );
  }

  return (
    <div className="flex max-w-3xl flex-col gap-3">
      <ol className="flex flex-col gap-3">
        {days.map((d) => {
          const entries = byDay.get(d) ?? [];
          const beside = relativeDay(d, today);
          const near = beside === "Today" || beside === "Tomorrow";
          return (
            <li key={d} className="glass-card p-4" suppressHydrationWarning>
              <div className="flex items-baseline justify-between gap-3 px-2 pb-1">
                <h3 className="text-sm font-semibold" suppressHydrationWarning>
                  {near ? (
                    <>
                      {beside} <span className="font-normal text-ink-60">{formatDay(d)}</span>
                    </>
                  ) : (
                    formatDay(d)
                  )}
                </h3>
                <span className="flex items-center gap-2 text-xs">
                  <MoonMark day={d} />
                  <DayForecast day={d} low />
                </span>
              </div>
              {entries.length > 0 ? (
                <ul className="flex flex-col">
                  {entries.map((e) => (
                    <li key={e.id}>
                      <EntryRow entry={e} day={d} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-2 py-2 text-sm text-ink-60">Nothing on today.</p>
              )}
            </li>
          );
        })}
      </ol>
      {left > 0 && (
        <button type="button" onClick={() => setExtra((n) => n + AGENDA_DAYS)} className={`${buttonClasses("ghost")} self-start`}>
          Show more
        </button>
      )}
    </div>
  );
}
