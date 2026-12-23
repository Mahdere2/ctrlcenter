"use client";

import { useEffect, useState } from "react";
import { SiteLink } from "./SiteHref";
import { useLocalePrefs } from "./PrefsProvider";
import { useLiveWeather } from "./useLiveWeather";
import { shortDate, timeString } from "@/lib/datetime";
import { placeLine, placeName, unitSymbol, weatherCodeToIcon, type CurrentWeather } from "@/lib/weather";

// Header widget: live date + clock in the visitor's effective time zone, plus
// the weather when enabled (server-rendered default, re-fetched client-side
// when the visitor's location/units differ).
export default function TimeWeather({
  initialDate,
  weatherEnabled,
  showClock = true,
  seconds = true,
  initial,
  centered = false,
}: {
  initialDate: string;
  weatherEnabled: boolean;
  showClock?: boolean;
  // Whether the clock counts them (#1225).
  seconds?: boolean;
  initial: CurrentWeather | null;
  // In the header card (#1027): the row spans the card, its hover with it,
  // and past 36rem its figures keep to the middle 33rem.
  centered?: boolean;
}) {
  const { timezone, timeFormat } = useLocalePrefs();
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    if (!showClock) return; // no clock to tick when it's hidden
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      // With no seconds to show, drawn again only on a new minute. Still
      // looked at each second, so a tablet that slept is right on waking.
      const at = new Date();
      setNow((shown) => (!seconds && shown && Math.floor(shown.getTime() / 60_000) === Math.floor(at.getTime() / 60_000) ? shown : at));
      timer = setTimeout(tick, 1000);
    };
    timer = setTimeout(tick, 0);
    return () => clearTimeout(timer);
  }, [showClock, seconds]);

  const { weather: read, waiting, location, units } = useLiveWeather(initial, weatherEnabled);
  // Their own place's on its way: its room, with the figures left unseen.
  const weather = read ?? waiting;
  // Before the clock's first tick, a space that keeps the line's height, so
  // the card is its full height from the first paint and the board's
  // layout doesn't move under it (#957).
  const time = now ? timeString(now, timezone, timeFormat, seconds) : "\u00a0";
  const date = now ? shortDate(now, timezone) : initialDate;
  const showWeather = weatherEnabled && weather;
  // The weather's place, whole, as it was picked ("Chicago, Illinois, US"),
  // the site's or the visitor's; a guess from the IP address says so (#741).
  const place = showWeather ? placeName(location) : "";
  // With only one of the two blocks present (weather or clock toggled off, or
  // the weather still loading), the two-ended row layout would leave the lone
  // block hugging the left edge with dead space beside it (#105) — center it
  // instead so the single-element card looks deliberate.
  const paired = Boolean(showWeather && showClock);

  const inner = (
    <>
      {/* The place heads the card, over both halves: centered above the
          divider, which hangs from it (#642). It spans the whole row and is
          cut short only past that, so no name can push the figures apart. */}
      {place && (
        <p
          className="flex max-w-full min-w-0 items-center gap-1 text-xs leading-4 tracking-wide text-ink-50 @min-[16rem]:col-span-full @min-[16rem]:w-0 @min-[16rem]:min-w-full @min-[16rem]:justify-center"
          title={placeLine(location)}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden>
            <path d="M12 21.5s7-6 7-11.5a7 7 0 1 0-14 0c0 5.5 7 11.5 7 11.5zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" />
          </svg>
          <span className="min-w-0 truncate">{place}</span>
        </p>
      )}
      {showWeather && (
        <>
          <div className={`flex items-center gap-2 @min-[20rem]:gap-3 ${read ? "" : "invisible"}`}>
            <span className="wx-icon text-xl @min-[19rem]:text-2xl @min-[20rem]:text-3xl @min-[22rem]:text-4xl" aria-hidden>
              {weatherCodeToIcon(weather.code, weather.isDay)}
            </span>
            <div>
              <p className="card-lead numbers text-base leading-tight font-semibold @min-[19rem]:text-lg @min-[20rem]:text-xl @min-[22rem]:text-2xl">
                {Math.round(weather.temperature)}
                {unitSymbol(units)}
              </p>
              <p className="text-xs text-ink-50">
                {Math.round(weather.humidity)}% humidity
              </p>
            </div>
          </div>
          {/* Under a place, the divider runs up to just below it, fading out
              at its foot: a plumb line from the pin. */}
          {showClock && (
            <div
              className={`hidden w-px @min-[16rem]:block ${
                place ? "-mt-[9px] self-stretch bg-linear-to-b from-fg/10 from-65% to-transparent" : "h-10 bg-fg/10"
              }`}
            />
          )}
        </>
      )}
      {showClock && (
        <div className={paired ? "text-right" : "text-right @min-[16rem]:text-center"}>
          <p
            className="card-lead text-base leading-tight font-semibold tabular-nums @min-[19rem]:text-lg @min-[20rem]:text-xl @min-[22rem]:text-2xl"
            suppressHydrationWarning
          >
            {time}
          </p>
          <p
            className="text-xs tracking-wide text-ink-50"
            suppressHydrationWarning
          >
            {date}
          </p>
        </div>
      )}
    </>
  );

  // The card chrome (glass surface) lives in the parent so an optional status
  // row can share the same card; this just renders the time/weather row with
  // its own padding. The parent card is a `@container`, so the row keys off the
  // card's own width: weather and clock sit either side of a divider at the
  // card's exact middle when it's wide enough, in equal halves so a place
  // above is centered over it, and stack vertically (divider hidden) when it
  // isn't — narrow cells stack instead of clipping. Side by side from 16rem,
  // where even a 320px phone's card is, since stacking left a lone column and
  // an empty half (#642): below 22rem the figures step down with the card, a
  // size smaller from 20rem (375 to 390px phones), two from 19rem (360px) and
  // three from 16rem (320px), the padding and gaps tighter with them, so
  // 100°F beside 12:55:13 PM still fits on one line; from 22rem they're full
  // size (#453: the stock span-8 card is 379px wide on a 1280px viewport,
  // a 13-inch laptop at 250% scaling), and a step roomier again from 24rem.
  // A half never shrinks below its content, so should the widest content
  // (100°F, 100% humidity, 12:55:13 PM) or a wider font outgrow it, the
  // divider gives way off center rather than clip. The gap is only the least
  // room each side of the divider (the halves hug the card's edges), and
  // from 22rem to 26rem it's 6px: at 16 and 20px, full-size figures in a
  // monospaced font ran up to 14px past a 354px card, a 402px phone's, and
  // the default font's widest ate 7px of its padding (#824's review). The
  // place sits 11px under
  // the card's edge and 13px over the figures, nearer them than the edge so
  // it reads as theirs. Stacked, on a card under 16rem, everything sits at the
  // right edge, the status line below too (StatusSummary), at the 16rem
  // sizes: the smallest the figures get is where they start, and each step
  // grows them. Those steps are what fits, so large text holds under 28rem
  // (`type-fit`, #824), every phone's card, and grows the figures from
  // there, where they have the room at 1.15. When
  // weather is on, the row links to the full forecast.
  const row = `type-fit card-part flex flex-col items-end gap-3 px-4 ${place ? "pt-[11px] pb-4" : "py-4"} @min-[16rem]:grid @min-[16rem]:items-center @min-[16rem]:gap-x-2 ${
    place ? "@min-[16rem]:gap-y-[13px]" : ""
  } @min-[16rem]:px-3 @min-[19rem]:gap-x-2.5 @min-[19rem]:px-4 @min-[20rem]:gap-x-3 @min-[22rem]:gap-x-1.5 @min-[22rem]:px-5 @sm:px-6 @min-[26rem]:gap-x-5 ${
    paired ? "@min-[16rem]:grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)]" : "@min-[16rem]:justify-items-center"
  }${centered ? " [--card-center:calc(50%_-_16.5rem)] @min-[36rem]:px-(--card-center)" : ""}`;
  return weatherEnabled ? (
    <SiteLink
      href="/weather"
      title="View forecast"
      // Its ring inside it: the card is cut off at its edge.
      className={`card-wash ${row} transition-colors hover:bg-fg/[0.03] focus-visible:-outline-offset-2`}
    >
      {inner}
    </SiteLink>
  ) : (
    <div className={row}>{inner}</div>
  );
}
