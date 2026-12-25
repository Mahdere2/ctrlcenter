import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// The background poller's tick (#289): when it checks, and the order of the
// record → prune → flush → alert steps. Every collaborator is mocked.
const calls: string[] = [];
let settings: {
  statusChecks: boolean;
  statusInterval?: number;
  siteUrl?: string;
  alerts: object;
  statusAnnouncements: object[];
};
let apps: { id: string; interval?: number; monitor?: boolean; url?: string; checkType?: string }[];
// How each app last read, as the history says, and what its check answers.
let reads: Record<string, boolean> = {};
let pending: Set<string> = new Set();

// The open outages the history reports, by app.
let outageStarts: [string, number][] = [];
vi.mock("./config", () => ({
  readConfigInternal: vi.fn(async () => ({ settings, apps })),
}));
// A check for "slow" waits until the test calls releaseSlow.
let releaseSlow: () => void = () => {};
vi.mock("./status-check", () => ({
  CHECK_CONCURRENCY: 4,
  checkSignature: (app: { id: string; url?: string }) => (app.url ? `sig:${app.id}:${app.url}` : `sig:${app.id}`),
  checkApp: vi.fn(async (app: { id: string }) => {
    calls.push(`check:${app.id}`);
    if (app.id === "boom") throw new Error("socket hang up");
    if (app.id === "slow") await new Promise<void>((r) => (releaseSlow = r));
    if (pending.has(app.id)) return { up: false, status: null, ms: 0, pending: true };
    return { up: true, status: 200, ms: 5 };
  }),
}));
// Its apps have no address, which a real one always does.
vi.mock("./status", async (original) => ({
  ...(await original<typeof import("./status")>()),
  checkQuestion: (app: { id: string }) => app.id,
}));
vi.mock("./status-history", () => ({
  loadHistory: vi.fn(async () => {}),
  openOutageStarts: vi.fn((ids: string[]) => new Map<string, number>(outageStarts.filter(([id]) => ids.includes(id)))),
  priorDownStreaks: vi.fn(() => {
    calls.push("prior");
    return new Map();
  }),
  noteChecks: vi.fn(),
  lastRead: vi.fn((id: string) => (id in reads ? { up: reads[id] } : null)),
  recordResults: vi.fn(() => calls.push("record")),
  pruneHistory: vi.fn((ids: string[]) => calls.push(`prune:${ids.join(",")}`)),
  flush: vi.fn(async () => calls.push("flush")),
}));
vi.mock("./alerts", () => ({
  processAlerts: vi.fn(async () => calls.push("alerts")),
  forgetUnchecked: vi.fn(async () => {}),
}));
const warn = vi.fn();
vi.mock("./log", () => ({
  log: { warn: (...a: unknown[]) => warn(...a), info: vi.fn() },
  errorReason: (e: unknown) => (e instanceof Error ? e.message : String(e)),
}));

let tick: () => Promise<void>;
let latestCheck: typeof import("./status-latest").latestCheck;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-09T12:00:00Z"));
  calls.length = 0;
  outageStarts = [];
  reads = {};
  pending = new Set();
  warn.mockClear();
  settings = { statusChecks: true, statusInterval: 5, alerts: {}, statusAnnouncements: [] };
  apps = [{ id: "a" }, { id: "b" }];
  vi.resetModules(); // fresh per-app schedule per test
  ({ tick } = await import("./status-poller"));
  const latest = await import("./status-latest");
  latest.clearLatestChecks();
  ({ latestCheck } = latest);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("status poller tick", () => {
  it("does nothing while status checks are off, or with no apps", async () => {
    settings.statusChecks = false;
    await tick();
    settings.statusChecks = true;
    apps = [];
    await tick();
    expect(calls).toEqual([]);
  });

  it("checks every app, then reads prior state BEFORE recording, prunes, flushes, alerts", async () => {
    await tick();
    expect(calls).toEqual([
      "check:a",
      "check:b",
      "prior",
      "record",
      "prune:a,b",
      "flush",
      "alerts",
    ]);
  });

  it("publishes each check for /api/status to serve (#278)", async () => {
    await tick();
    expect(latestCheck("a")).toEqual({
      result: { id: "a", up: true, status: 200, ms: 5 },
      at: Date.now(),
      signature: "sig:a",
    });
  });

  it("skips apps with monitoring off but keeps their history (#296)", async () => {
    apps = [{ id: "a" }, { id: "b", monitor: false }];
    await tick();
    expect(calls.filter((c) => c.startsWith("check:"))).toEqual(["check:a"]);
    expect(calls).toContain("prune:a,b");
  });

  // With none left to check, the round ends before the alerts' own look.
  it("says which apps are checked, none with status checks off, so what a channel missed about another goes (#875)", async () => {
    const { forgetUnchecked } = await import("./alerts");
    await tick();
    expect(vi.mocked(forgetUnchecked).mock.lastCall?.[0]).toEqual(new Set(["a", "b"]));
    settings.statusChecks = false;
    await tick();
    expect(vi.mocked(forgetUnchecked).mock.lastCall?.[0]).toEqual(new Set());
  });

  it("records apps under maintenance as such and keeps them out of alerting (#293)", async () => {
    const { recordResults } = await import("./status-history");
    const { processAlerts } = await import("./alerts");
    settings.statusAnnouncements = [
      { id: "m", kind: "maintenance", title: "", body: "", startsAt: "", endsAt: "", apps: ["b"] },
    ];
    await tick();
    expect(vi.mocked(recordResults).mock.lastCall?.[2]).toEqual(new Set(["b"]));
    const alerted = vi.mocked(processAlerts).mock.lastCall?.[0] as { id: string }[];
    expect(alerted.map((r) => r.id)).toEqual(["a"]);
  });

  // #766: no reading, so nothing recorded or alerted on.
  it("leaves out a push check waiting for its first ping, and checks it again next tick", async () => {
    const { recordResults } = await import("./status-history");
    apps = [{ id: "a" }, { id: "job", checkType: "push", interval: 1440 }];
    pending.add("job");
    await tick();
    const recorded = () => (vi.mocked(recordResults).mock.lastCall?.[0] as { id: string }[]).map((r) => r.id);
    expect(recorded()).toEqual(["a"]);
    calls.length = 0;
    vi.advanceTimersByTime(60_000);
    pending.clear();
    await tick();
    expect(calls.filter((c) => c.startsWith("check:"))).toEqual(["check:job"]);
    expect(recorded()).toEqual(["job"]);
  });

  // #775: a call that said the job failed was only seen when the check was
  // next due, up to an hour on, and lost if the server restarted meanwhile.
  it("checks a push check at the next tick when its job calls to say it failed, or it's back", async () => {
    const { recordPush, resetPushState } = await import("./push");
    resetPushState();
    apps = [{ id: "job", checkType: "push", interval: 1440 }];
    reads = { job: true };
    const checked = async () => {
      calls.length = 0;
      vi.advanceTimersByTime(60_000);
      await tick();
      return calls.includes("check:job");
    };
    await tick();
    expect(await checked()).toBe(false);
    // Up, and it calls as it should: no news.
    recordPush("job");
    expect(await checked()).toBe(false);
    recordPush("job", Date.now(), true);
    expect(await checked()).toBe(true);
    reads = { job: false };
    expect(await checked()).toBe(false);
    recordPush("job", Date.now(), true);
    expect(await checked()).toBe(false);
    recordPush("job");
    expect(await checked()).toBe(true);
    resetPushState();
  });

  // #775: an app with no URL links to its page here.
  it("hands the alerts the site's own address", async () => {
    const { processAlerts } = await import("./alerts");
    settings.siteUrl = "https://home.test";
    await tick();
    expect(vi.mocked(processAlerts).mock.lastCall?.[4]).toMatchObject({ url: "https://home.test" });
  });

  // #566: read before the round is recorded, which closes the outage.
  it("tells the alerts how long each app that is back was down", async () => {
    const { processAlerts } = await import("./alerts");
    const { openOutageStarts, recordResults } = await import("./status-history");
    outageStarts = [["a", Date.now() - 4 * 60_000]];
    await tick();
    expect(vi.mocked(openOutageStarts).mock.lastCall?.[0]).toEqual(["a", "b"]);
    expect(vi.mocked(openOutageStarts).mock.invocationCallOrder.at(-1)).toBeLessThan(
      vi.mocked(recordResults).mock.invocationCallOrder.at(-1)!
    );
    expect(vi.mocked(processAlerts).mock.lastCall?.[5]).toEqual(new Map([["a", 240]]));
  });

  it("checks each app on its own interval (#292)", async () => {
    apps = [{ id: "a" }, { id: "b", interval: 1 }];
    await tick();
    expect(calls.filter((c) => c.startsWith("check:"))).toEqual(["check:a", "check:b"]);
    calls.length = 0;
    vi.advanceTimersByTime(60_000);
    await tick();
    // Only b's 1-minute interval has passed; a waits out the global 5.
    expect(calls.filter((c) => c.startsWith("check:"))).toEqual(["check:b"]);
  });

  // #895: a changed check kept its old result until its interval was up.
  it("checks an app whose check has changed on the next tick, not a whole interval on", async () => {
    await tick();
    calls.length = 0;
    apps = [{ id: "a", url: "https://new.lan" }, { id: "b" }];
    vi.advanceTimersByTime(60_000);
    await tick();
    expect(calls.filter((c) => c.startsWith("check:"))).toEqual(["check:a"]);
    expect(latestCheck("a")?.signature).toBe("sig:a:https://new.lan");
    // Then back on its interval.
    calls.length = 0;
    vi.advanceTimersByTime(60_000);
    await tick();
    expect(calls).toEqual([]);
  });

  it("waits out the configured interval between rounds", async () => {
    await tick();
    calls.length = 0;
    vi.advanceTimersByTime(4 * 60_000);
    await tick();
    expect(calls).toEqual([]);
    vi.advanceTimersByTime(60_000);
    await tick();
    expect(calls).toContain("check:a");
  });

  it("treats a round a few ms short of the interval as due (#401)", async () => {
    // `now` is read after awaits of varying length, so a tick can land just
    // short of a whole interval; it used to wait a whole extra tick then.
    await tick();
    calls.length = 0;
    vi.advanceTimersByTime(5 * 60_000 - 5);
    await tick();
    expect(calls.filter((c) => c.startsWith("check:"))).toEqual(["check:a", "check:b"]);
  });

  it("checks a 1-minute app on the first regular tick after the early first round (#401)", async () => {
    // The first round runs 8 s in, so the tick at 60 s found only 52 s gone
    // and the app skipped to 120 s.
    apps = [{ id: "a" }, { id: "b", interval: 1 }];
    await tick();
    calls.length = 0;
    vi.advanceTimersByTime(52_000);
    await tick();
    expect(calls.filter((c) => c.startsWith("check:"))).toEqual(["check:b"]);
  });

  it("passes each app's interval to the prior-state read", async () => {
    const { priorDownStreaks } = await import("./status-history");
    apps = [{ id: "a" }, { id: "b", interval: 1 }];
    await tick();
    expect(vi.mocked(priorDownStreaks).mock.lastCall?.[0]).toEqual([
      { id: "a", intervalMs: 5 * 60_000 },
      { id: "b", intervalMs: 60_000 },
    ]);
  });

  it("runs one round at a time: a tick during a slow round is skipped (#391)", async () => {
    apps = [{ id: "slow" }, { id: "b", interval: 1 }];
    const first = tick();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.filter((c) => c.startsWith("check:"))).toEqual(["check:slow", "check:b"]);
    // A minute on, b is due again, but the first round hasn't recorded yet.
    calls.length = 0;
    vi.advanceTimersByTime(60_000);
    await tick();
    expect(calls).toEqual([]);
    releaseSlow();
    await first;
    expect(calls).toEqual(["prior", "record", "prune:slow,b", "flush", "alerts"]);
    // Once it's done, the next tick runs.
    calls.length = 0;
    await tick();
    expect(calls).toContain("check:b");
  });

  it("logs a failed round instead of throwing, and stops before recording", async () => {
    apps = [{ id: "boom" }];
    await expect(tick()).resolves.toBeUndefined();
    expect(calls).not.toContain("record");
    expect(warn).toHaveBeenCalledWith("status poll tick failed", { reason: "socket hang up" });
  });
});
