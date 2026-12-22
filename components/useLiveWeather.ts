"use client";

import { useCallback, useMemo, useState } from "react";
import { useLocalePrefs } from "./PrefsProvider";
import { usePolling } from "./usePolling";
import {
  cardForecast,
  cardForecastIn,
  fetchForecast,
  fetchWeather,
  temperatureIn,
  type CardForecast,
  type CurrentWeather,
  type Units,
} from "@/lib/weather";
import type { AmbientForecast } from "@/lib/ambient";

// A reading with the units it was read in: the server's is in the site's,
// and one fetched here in the viewer's as they were then. Shown in the
// viewer's units now, whatever it was read in, so a figure never wears the
// other system's sign (#1030: "54°C" showed for a moment, °F's figure with
// the account's unit).
type Reading<T> = { value: T; units: Units };
type Read<T> = (latitude: number, longitude: number, units: Units, signal: AbortSignal) => Promise<T | null>;
type Convert<T> = (value: T, from: Units, to: Units) => T;

// A reading for the visitor's effective location and units: the server's
// first, then fetched live on mount and every ten minutes while the tab is
// visible, rather than relying on the server-cached seed. This keeps a card
// current and in step with the /weather page, which refetches the same way.
// `read` and `convert` are each one function, not made anew at each render.
function useLive<T>(initial: T | null, enabled: boolean, read: Read<T>, convert: Convert<T>) {
  const { location, units, siteUnits } = useLocalePrefs();
  const [fetched, setFetched] = useState<Reading<T> | null>(null);
  // Whether the last read got nothing: with no reading to show either, the
  // card says so.
  const [failed, setFailed] = useState(false);
  const load = useCallback(
    async (signal: AbortSignal) => {
      const value = await read(location.latitude, location.longitude, units, signal);
      if (signal.aborted) return;
      if (value) setFetched({ value, units });
      setFailed(!value);
    },
    [read, location.latitude, location.longitude, units]
  );
  usePolling(load, 10 * 60 * 1000, { enabled });
  const value = fetched ? fetched.value : initial;
  const from = fetched ? fetched.units : siteUnits;
  const shown = useMemo(() => (value ? convert(value, from, units) : null), [value, convert, from, units]);
  return { shown, failed, location, units };
}

const currentIn: Convert<CurrentWeather> = (w, from, to) =>
  from === to ? w : { ...w, temperature: temperatureIn(w.temperature, from, to) };
const ambientIn: Convert<AmbientForecast> = (f, from, to) =>
  from === to
    ? f
    : {
        current: currentIn(f.current, from, to),
        daily: f.daily.map((d) => ({ ...d, max: temperatureIn(d.max, from, to), min: temperatureIn(d.min, from, to) })),
      };
const readAmbient: Read<AmbientForecast> = async (...at) => {
  const f = await fetchForecast(...at);
  return f && { current: f.current, daily: f.daily };
};
const readCard: Read<CardForecast> = async (...at) => {
  const f = await fetchForecast(...at);
  return f && cardForecast(f);
};

// The current weather, for the header card.
export function useLiveWeather(initial: CurrentWeather | null, enabled: boolean) {
  const { shown: weather, location, units } = useLive(initial, enabled, fetchWeather, currentIn);
  return { weather, location, units };
}

// The same for the kiosk's ambient view (#847), which shows the week's
// forecast under the reading: the forecast the /weather page fetches, for
// the visitor's own place and units, kept as current as it is there.
export function useLiveForecast(initial: AmbientForecast | null, enabled: boolean) {
  const { shown: forecast, location, units } = useLive(initial, enabled, readAmbient, ambientIn);
  return { forecast, location, units };
}

// And for a weather card (#1226), which has the hours too.
export function useCardForecast(initial: CardForecast | null) {
  const { shown: forecast, failed, location, units } = useLive(initial, true, readCard, cardForecastIn);
  return { forecast, failed, location, units };
}
