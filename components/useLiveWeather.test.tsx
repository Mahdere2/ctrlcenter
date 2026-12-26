import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useLiveWeather } from "./useLiveWeather";

// Which reading a weather card shows: the server's, for the site's place, or
// this browser's own.
const poll = vi.hoisted(() => ({ load: null as null | ((signal: AbortSignal) => Promise<void>), every: 0 }));
vi.mock("./usePolling", () => ({ usePolling: (load: (signal: AbortSignal) => Promise<void>, every: number) => void Object.assign(poll, { load, every }) }));
const SITE = { latitude: 38.9, longitude: -77, label: "Washington", isDefault: true };
const OSLO = { latitude: 59.9, longitude: 10.7, label: "Oslo", isDefault: false };
const prefs = vi.hoisted(() => ({ location: {} as object }));
vi.mock("./PrefsProvider", () => ({ useLocalePrefs: () => ({ units: "metric", siteUnits: "metric", ...prefs }) }));

const site = { temperature: 20, humidity: 50, code: 0, isDay: true };
let answer: number | null;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => (answer === null ? new Response("", { status: 503 }) : Response.json({ current: { temperature_2m: answer, weather_code: 3 } })))
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mount(location: object) {
  prefs.location = location;
  const { result, rerender } = renderHook(({ initial }) => useLiveWeather(initial, true), { initialProps: { initial: site } });
  return {
    shown: () => result.current.weather?.temperature ?? null,
    waiting: () => result.current.waiting?.temperature ?? null,
    // The next read, answered with this temperature, or not at all.
    read: async (t: number | null) => {
      answer = t;
      await act(() => poll.load!(new AbortController().signal));
    },
    rerender,
  };
}

describe("useLiveWeather", () => {
  it("shows the server's reading until this browser's own comes", async () => {
    const card = mount(SITE);
    expect(card.shown()).toBe(20);
    await card.read(21);
    expect(card.shown()).toBe(21);
  });

  it("goes back to the server's, kept current, once its own is an hour old and no newer comes", async () => {
    const card = mount(SITE);
    await card.read(21);
    vi.setSystemTime(Date.now() + 10 * 60_000);
    await card.read(null);
    expect(card.shown()).toBe(21);
    vi.setSystemTime(Date.now() + 60 * 60_000);
    await card.read(null);
    card.rerender({ initial: { ...site, temperature: 15 } });
    expect(card.shown()).toBe(15);
  });

  it("never shows the site's weather as someone's own place's: it only keeps its room until theirs comes", async () => {
    const card = mount(OSLO);
    expect(card.shown()).toBeNull();
    expect(card.waiting()).toBe(20);
    expect(poll.every).toBe(600_000);
    await card.read(null);
    expect(card.shown()).toBeNull();
    expect(card.waiting()).toBeNull();
    // Nothing to show: tried again in a minute, not ten.
    expect(poll.every).toBe(60_000);
    await card.read(-4);
    expect(card.shown()).toBe(-4);
    expect(poll.every).toBe(600_000);
  });

  it("drops the last place's weather when the place changes", async () => {
    const card = mount(OSLO);
    await card.read(-4);
    prefs.location = SITE;
    card.rerender({ initial: site });
    expect(card.shown()).toBe(20);
  });
});
