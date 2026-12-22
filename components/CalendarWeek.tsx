"use client";

import { useLocalePrefs } from "./PrefsProvider";
import { agendaRows, addDays, entriesByDay, entryOver, entryTimeOn, formatDay, type CalendarEntry, type CalendarSource } from "@/lib/calendar-page";
import { dayKeyAt } from "@/lib/calendar";
import { NothingUpcoming } from "./AgendaList";
import { SourceDot } from "./calendar/SourceDot";

// A calendar's card where it's wide (#1224): the seven days from today, a
// column each, then what's next after them, where the week holds fewer than
// the card is set to list. Read only, as the list is; the calendar page,
// behind the card's View calendar, has each thing's details.
export const WEEK_LISTED = 4;

export default function CalendarWeek({ entries, sources, now, count, quiet = true }: { entries: CalendarEntry[]; sources: CalendarSource[]; now: number; count: number; quiet?: boolean }) {
  const { timezone } = useLocalePrefs();
  const by = new Map(sources.map((s) => [s.id, s]));
  const today = dayKeyAt(now, timezone);
  const last = addDays(today, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  // Gone once it's over, as from the list.
  const ahead = entries.filter((e) => !entryOver(e, now, timezone));
  const byDay = entriesByDay(ahead, sources, timezone, today, last, now);
  const later = agendaRows(ahead, now, timezone, (rows) => {
    const after = rows.filter((r) => r.iso > last);
    return after.slice(0, Math.max(0, count - (rows.length - after.length)));
  });
  if (ahead.length === 0) return <NothingUpcoming quiet={quiet} />;
  return (
    <div className="flex flex-col gap-5">
      <ol className="grid grid-cols-7 divide-x divide-fg/10">
        {days.map((day, i) => {
          const list = byDay.get(day) ?? [];
          return (
            <li key={day} className="flex min-w-0 flex-col gap-2.5 px-3 first:pl-0 last:pr-0" suppressHydrationWarning>
              <p className="flex flex-wrap items-baseline gap-x-1.5" suppressHydrationWarning>
                <span className={`text-sm font-semibold ${i === 0 ? "text-ink-90" : "text-ink-70"}`} suppressHydrationWarning>
                  {i === 0 ? "Today" : formatDay(day, { weekday: "short" })}
                </span>
                <span className="text-xs text-ink-55 tabular-nums" suppressHydrationWarning>
                  {formatDay(day, { month: "short", day: "numeric" })}
                </span>
              </p>
              {list.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {list.slice(0, WEEK_LISTED).map((e) => (
                    <li key={e.id} className="flex min-w-0 gap-1.5">
                      <SourceDot source={by.get(e.source)} className="mt-1.5 h-2 w-2" />
                      <div className="min-w-0">
                        <p title={e.title} className="line-clamp-2 text-sm leading-snug text-ink-90 [overflow-wrap:anywhere]">
                          {e.title}
                        </p>
                        <p className="line-clamp-2 text-xs text-ink-55" suppressHydrationWarning>
                          {/* What takes the day says what or where it is, in place of a time. */}
                          {[e.allDay ? null : entryTimeOn(e, day, timezone), e.detail, e.where].filter(Boolean).join(" · ") || "All day"}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {list.length > WEEK_LISTED && <p className="text-xs text-ink-60">+{list.length - WEEK_LISTED} more</p>}
            </li>
          );
        })}
      </ol>
      {later.length > 0 && (
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1.5 border-t border-fg/10 pt-4 text-sm">
          <p className="font-semibold text-ink-70">Later</p>
          <ul className="contents">
            {later.map(({ entry: e, day }) => (
              <li key={e.id} className="flex min-w-0 items-baseline gap-2">
                <SourceDot source={by.get(e.source)} />
                <span className="truncate text-ink-90">{e.title}</span>
                <span className="shrink-0 text-xs text-ink-55" suppressHydrationWarning>
                  {day}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
