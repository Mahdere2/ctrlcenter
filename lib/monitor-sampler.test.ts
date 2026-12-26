import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { historyOf, loadHistory, metricsOf, recordSnapshot, resetHistory } from "./monitor-history";
import { SAMPLE_AT_MS, startMonitorSampler, untilNextSample } from "./monitor-sampler";
import { SERVICE_IDS, SERVICE_META } from "./services/ids";

// The service answers `took` ms after it's asked, unless it's down, and the
// server's clock runs `late` ms on from each tick, as a busy server's does.
const service = vi.hoisted(() => ({ took: 0, late: 0, down: (): boolean => false }));
vi.mock("./monitor", () => ({
  getMonitorSnapshot: vi.fn(async () => {
    vi.setSystemTime(Date.now() + service.late);
    if (!service.down()) recordSnapshot("nas", "docker", { totals: { running: 3, stopped: 0, unhealthy: 0 } }, Date.now() + service.took);
    return [];
  }),
}));
vi.mock("./config", () => ({ readConfigInternal: async () => ({ integrations: [{ id: "nas" }] }) }));
vi.mock("./integration-alerts", () => ({ checkIntegrationAlerts: async () => {} }));

const MINUTE = 60_000;
const NOON = Date.parse("2026-12-24T12:00:00Z");

beforeEach(() => {
  resetHistory();
  Object.assign(service, { took: 0, late: 0, down: () => false });
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

// #1138: a chart skipped a minute now and then, though nothing was wrong.
describe("the Monitor's sampler", () => {
  it("has a reading for every minute on a server whose ticks run late, and a gap only while the service is down", async () => {
    // Started just short of a minute's edge.
    vi.setSystemTime(NOON - 2 * MINUTE - 200);
    Object.assign(service, { took: 40, late: 25 });
    const from = NOON + 20 * MINUTE;
    service.down = () => Date.now() >= from && Date.now() < from + 3 * MINUTE;
    // The saved history is read from the disk, in real time: on a busy machine
    // the first minutes here had gone by before it was.
    await loadHistory();
    startMonitorSampler();
    while (Date.now() < NOON + 59 * MINUTE + 59_000) await vi.advanceTimersByTimeAsync(1_000);
    const { at, series } = historyOf("nas", "hour", NOON + 59 * MINUTE);
    const missing = at.filter((_, i) => series.running[i] === null).map((t) => (t - NOON) / MINUTE);
    expect(missing).toEqual([20, 21, 22]);
  });

  it("samples at the same point of each minute, whenever the last one was", () => {
    const at = (s: number) => untilNextSample(NOON + s * 1_000) + s * 1_000;
    expect(at(10)).toBe(SAMPLE_AT_MS);
    expect(at(45)).toBe(MINUTE + SAMPLE_AT_MS);
    // Rung a moment early, and four seconds late.
    expect(at(44.998)).toBe(MINUTE + SAMPLE_AT_MS);
    expect(at(49)).toBe(MINUTE + SAMPLE_AT_MS);
  });

  // A snapshot younger than its live rate is served as it is, so one read
  // for a page just before a minute's edge left the next minute's sample
  // with nothing new.
  it("comes later in the minute than any charted service's snapshot stays fresh", () => {
    // Something of what each charted service reports.
    const data = {
      downSpeed: 1, streamCount: 1, pending: 1, clients: { total: 1 }, totals: { running: 1 }, pools: [], apps: [],
      array: { started: true, usedRatio: 0.5 }, nodes: [], guests: { running: 1 }, entities: { total: 1 },
      fields: [{ label: "Streams", value: "1", number: 1 }, { label: "Transcoding", value: "0", number: 0 }],
    };
    const charted = SERVICE_IDS.filter((t) => metricsOf(t, data) !== null);
    expect(charted).toEqual(expect.arrayContaining(["unraid", "docker", "emby", "homeassistant"]));
    for (const t of charted) expect(SERVICE_META[t].liveMs, t).toBeLessThan(SAMPLE_AT_MS);
  });
});
