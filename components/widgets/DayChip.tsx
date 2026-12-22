// How far off a date is, as a countdown's row and a holiday's say it:
// today and tomorrow in the accent, what's past set back.
export function chipText(days: number): string {
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

export default function DayChip({ days }: { days: number }) {
  const highlight = days === 0 || days === 1;
  return (
    <span
      className={`shrink-0 rounded-full px-2 py-0.5 text-xs tabular-nums ${highlight ? "font-medium" : days < 0 ? "text-ink-45" : "bg-fg/10 text-ink-60"}`}
      style={highlight ? { background: "color-mix(in srgb, var(--accent-from) 22%, transparent)", color: "var(--fg)" } : undefined}
    >
      {chipText(days)}
    </span>
  );
}
