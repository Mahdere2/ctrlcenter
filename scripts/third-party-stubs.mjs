// Fixed answers for the third-party services the pages call (#690), so the
// smoke run never leaves the machine for them:
//
// - ipwho.is, the visitor's first-visit location lookup, fires on every page
//   a fresh browser opens. Live, GitHub's shared runners got HTTP 429 for all
//   of the ~380 a run, two warnings each.
// - Open-Meteo's forecast (the weather widget and page, from the server and
//   the browser) and geocoding (the city search).
// - bigdatacloud's reverse geocoding, for "Use my location".
//
// The location lookup answers "not found", as the rate-limited one did, so
// visitors keep the site's default location and the pages render as before.
// The weather is the same every run: values fixed, times from the current
// hour, so the hourly and 7-day views stay current.
import http from "node:http";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// "2026-12-05T14:00", the API's local-time format: the place's own time,
// as timezone=auto gives it. Each `ms` here is already shifted to it.
const isoMinute = (ms) => new Date(ms).toISOString().slice(0, 16);
const isoDate = (ms) => new Date(ms).toISOString().slice(0, 10);

// How far a zone is ahead of UTC at `ms`, in ms; 0 for a zone Intl doesn't
// know. Taken once per answer: across a change of clocks the later hours
// are an hour out, which nothing here looks at.
function zoneOffset(zone, ms) {
  try {
    return offsetIn(zone, ms);
  } catch {
    return 0;
  }
}

function offsetIn(zone, ms) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value])
  );
  const local = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return local - Math.floor(ms / 1000) * 1000;
}

// The forecast as the place in `zone` would get it: its times are that
// zone's, as Open-Meteo's are the place's own (#959). The sample instance
// is in Chicago; times in UTC there started its hours six hours on.
export function forecast(params, zone = "UTC") {
  const metric = params.get("temperature_unit") === "celsius";
  const t = (f) => (metric ? Math.round(((f - 32) * 5) / 9 * 10) / 10 : f);
  const offset = zoneOffset(zone, Date.now());
  const now = Date.now() + offset;
  const hour = Math.floor(now / HOUR) * HOUR;
  const day = Math.floor(now / DAY) * DAY;
  // Cloudy, then partly cloudy, then clear, then rain: codes the icons and
  // the day/night swap both get exercised by.
  const codes = [3, 2, 1, 0, 61, 3, 2];
  const hours = Array.from({ length: 48 }, (_, i) => hour + i * HOUR);
  const days = Array.from({ length: 7 }, (_, i) => day + i * DAY);
  const isDay = (ms) => (new Date(ms).getUTCHours() >= 7 && new Date(ms).getUTCHours() < 17 ? 1 : 0);
  // A day's chance of rain is the most of its hours' (#819: "0% today"
  // stood over hours of up to 55%), past the hours given, a pattern.
  const rain = hours.map((_, i) => (i % 12) * 5);
  const dayRain = days.map((ms, i) => {
    const within = hours.flatMap((h, k) => (h >= ms && h < ms + DAY ? [rain[k]] : []));
    return within.length > 0 ? Math.max(...within) : (i * 15) % 90;
  });
  return {
    latitude: Number(params.get("latitude")) || 0,
    longitude: Number(params.get("longitude")) || 0,
    timezone: zone === "UTC" ? "GMT" : zone,
    utc_offset_seconds: offset / 1000,
    current: {
      time: isoMinute(Math.floor(now / (15 * 60_000)) * 15 * 60_000),
      temperature_2m: t(54),
      relative_humidity_2m: 62,
      apparent_temperature: t(51),
      weather_code: 3,
      is_day: isDay(now),
      cloud_cover: 80,
      pressure_msl: 1016.2,
      wind_speed_10m: 9.4,
      wind_direction_10m: 240,
      wind_gusts_10m: 18.1,
      precipitation: 0,
    },
    hourly: {
      time: hours.map(isoMinute),
      temperature_2m: hours.map((_, i) => t(54 + Math.round(6 * Math.sin(i / 4)))),
      weather_code: hours.map((_, i) => codes[Math.floor(i / 7) % codes.length]),
      precipitation_probability: rain,
      is_day: hours.map(isDay),
      uv_index: hours.map((ms) => (isDay(ms) ? 3 : 0)),
    },
    daily: {
      time: days.map(isoDate),
      weather_code: days.map((_, i) => codes[i % codes.length]),
      temperature_2m_max: days.map((_, i) => t(58 + i)),
      temperature_2m_min: days.map((_, i) => t(41 + i)),
      sunrise: days.map((ms) => isoMinute(ms + 7 * HOUR + 12 * 60_000)),
      sunset: days.map((ms) => isoMinute(ms + 16 * HOUR + 48 * 60_000)),
      precipitation_probability_max: dayRain,
      uv_index_max: days.map(() => 3.5),
      wind_speed_10m_max: days.map((_, i) => 10 + i),
    },
  };
}

const CITIES = [
  { id: 4887398, name: "Chicago", latitude: 41.85003, longitude: -87.65005, country_code: "US", admin1: "Illinois", timezone: "America/Chicago" },
  { id: 2950159, name: "Berlin", latitude: 52.52437, longitude: 13.41053, country_code: "DE", admin1: "Land Berlin", timezone: "Europe/Berlin" },
  { id: 2643743, name: "London", latitude: 51.50853, longitude: -0.12574, country_code: "GB", admin1: "England", timezone: "Europe/London" },
];

export function geocoding(params) {
  const name = (params.get("name") ?? "").toLowerCase();
  const results = CITIES.filter((c) => c.name.toLowerCase().startsWith(name.slice(0, 3)));
  return results.length ? { results } : {};
}

// The pages fetch these cross-origin, so the answer carries the CORS header
// the real services send; without it the browser drops the response.
const json = (body) => ({
  status: 200,
  contentType: "application/json",
  headers: { "access-control-allow-origin": "*" },
  body: JSON.stringify(body),
});

// Answer every third-party request a page in `context` makes; anything else
// goes through untouched.
// `zone`: where the weather is for, as for the local stand-in below.
export async function stubThirdParty(context, zone = "UTC") {
  await context.route("https://ipwho.is/**", (route) =>
    route.fulfill(json({ success: false, message: "Stubbed for the smoke run" }))
  );
  await context.route("https://api.open-meteo.com/**", (route) =>
    route.fulfill(json(forecast(new URL(route.request().url()).searchParams, zone)))
  );
  await context.route("https://geocoding-api.open-meteo.com/**", (route) =>
    route.fulfill(json(geocoding(new URL(route.request().url()).searchParams)))
  );
  await context.route("https://api.bigdatacloud.net/**", (route) =>
    route.fulfill(json({ city: "Chicago", locality: "Chicago", countryCode: "US" }))
  );
}

// A local stand-in for Open-Meteo's /v1/forecast, for the server's own
// weather requests: start it, then run the app with
// CTRLCENTER_WEATHER_API=<base>.
// `zone` is where the instance's weather is for (see forecast).
export async function startWeatherStub(zone = "UTC") {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== "/v1/forecast") {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(forecast(url.searchParams, zone)));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
