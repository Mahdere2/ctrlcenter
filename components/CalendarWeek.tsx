"use client";

import { useLocalePrefs } from "./PrefsProvider";
import { LATER_LISTED, addDays, aheadRows, cardDetail, cardTime, dayPicks, entriesByDay, formatDay, rowWords, type CalendarEntry, type CalendarSource } from "@/lib/calendar-page";
import { dayKeyAt } from "@/lib/calendar";
import { NothingUpcoming } from "./AgendaList";
import { SourceDot } from "./calendar/SourceDot";

// A calendar's card where it's wide (#1224): the seven days from today, and
// what's next after them. A column each where words fit one, else two rows
// of four with what's later in the eighth place, by the card's own width.
// Read only, as the list is; the calendar page, behind the card's View
// calendar, has each thing's details.
const WEEK_LISTED = 4;

// A cell's line on its left, on all but a row's first: every fourth cell
// begins a row, or the first alone where the seven are side by side.
const cell = (i: number) =>
  i === 0 ? "pr-3" : i === 4 ? "pr-3 @5xl:border-l @5xl:border-fg/10 @5xl:pl-3" : "border-l border-fg/10 px-3";

export default function CalendarWeek({ entries, sources, now, quiet = true }: { entries: CalendarEntry[]; sources: CalendarSource[]; now: number; quiet?: boolean }) {
  const { timezone } = useLocalePrefs();
  const by = new Map(sources.map((s) => [s.id, s]));
  const today = dayKeyAt(now, timezone);
  const last = addDays(today, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  // Gone once it's over, as from the list.
  const ahead = aheadRows(entries, now, timezone);
  if (ahead.length === 0) return <NothingUpcoming quiet={quiet} />;
  const byDay = entriesByDay(ahead.map((r) => r.entry), sources, timezone, today, last, now);
  // Episodes are the week's alone: a busy Sonarr's would be all of Later.
  const later = ahead.filter((r) => r.iso > last && r.entry.source !== "episodes").slice(0, LATER_LISTED);
  const item = (e: CalendarEntry, said: string[]) => (
    <li key={e.id} className="flex min-w-0 gap-1.5">
      <SourceDot source={by.get(e.source)} className="mt-1.5 h-2 w-2" />
      <div className="min-w-0">
        <p title={e.title} className="line-clamp-2 text-sm leading-snug [overflow-wrap:anywhere] text-ink-90">
          {e.title}
        </p>
        <p className="line-clamp-2 text-xs text-pretty text-ink-55" suppressHydrationWarning>
          {said.filter(Boolean).join(" · ")}
        </p>
      </div>
    </li>
  );
  return (
    <ol className="grid grid-cols-4 gap-y-6 @5xl:grid-cols-7">
      {days.map((day, i) => {
        const list = byDay.get(day) ?? [];
        const picks = dayPicks(list, WEEK_LISTED);
        return (
          <li key={day} className={`flex min-w-0 flex-col gap-2.5 ${cell(i)}`} suppressHydrationWarning>
            <p className="flex flex-wrap items-baseline gap-x-1.5" suppressHydrationWarning>
              <span className={`text-sm font-semibold ${i === 0 ? "text-ink-90" : "text-ink-70"}`} suppressHydrationWarning>
                {i === 0 ? "Today" : formatDay(day, { weekday: "short" })}
              </span>
              <span className="text-xs text-ink-55 tabular-nums" suppressHydrationWarning>
                {formatDay(day, { month: "short", day: "numeric" })}
              </span>
            </p>
            {picks.length > 0 && (
              <ul className="flex flex-col gap-2">
                {picks.map((e) => {
                  const time = cardTime(e, day, timezone, now);
                  const what = [cardDetail(e) ?? "", e.where ?? ""];
                  // What takes the day says what or where it is, in place of a time.
                  return item(e, e.allDay && time !== "Now" && what.some(Boolean) ? what : [time, ...what]);
                })}
              </ul>
            )}
            {list.length > picks.length && <p className="pl-3.5 text-xs text-ink-60">+{list.length - picks.length} more</p>}
          </li>
        );
      })}
      {later.length > 0 && (
        <li className="flex min-w-0 flex-col gap-2.5 border-l border-fg/10 pl-3 @5xl:col-span-7 @5xl:flex-row @5xl:gap-6 @5xl:border-t @5xl:border-l-0 @5xl:pt-4 @5xl:pl-0">
          <p className="text-sm leading-snug font-semibold text-ink-70">Later</p>
          <ul className="flex min-w-0 flex-col gap-2 @5xl:grid @5xl:flex-1 @5xl:grid-cols-3 @5xl:gap-6">
            {later.map((row) => {
              const { day, time } = rowWords(row, now, timezone);
              return item(row.entry, [day, row.entry.allDay ? "" : time, cardDetail(row.entry) ?? "", row.entry.where ?? ""]);
            })}
          </ul>
        </li>
      )}
    </ol>
  );
}
