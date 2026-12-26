// What a channel is told across CtrlCenter's own stops: the poller, the
// history in its database, the alerts and the push checks together, with only
// the services and the channel made up. Each `start` is a new process, with
// nothing but what the last one left in its files.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { appItemSchema, settingsSchema, type AppItem, type Settings } from "./schema";
import { params, request } from "./testing/routes";

const MIN = 60_000;
const HOUR = 60 * MIN;
const START = Date.UTC(2026, 11, 14, 21, 2);

let dir: string;
let now: number;
let settings: Settings;
let apps: AppItem[];
// What answers a check, and how the channel answers an alert.
let up: Record<string, boolean>;
let status: number;
let told: string[];
let checks: { id: string; at: number }[];

vi.mock("./config", () => ({ readConfigInternal: vi.fn(async () => ({ settings, apps, auth: { users: [] } })) }));
// Made again for each process: a mock outlives resetModules, and the real
// one's push checks with it.
const answering = () =>
  vi.doMock("./status-check", async (original) => {
    const real = await original<typeof import("./status-check")>();
    return {
      ...real,
      checkApp: vi.fn(async (app: AppItem, ctx: Parameters<typeof real.checkApp>[1]) => {
        checks.push({ id: app.id, at: Date.now() });
        if (app.checkType === "push") return real.checkApp(app, ctx);
        return up[app.id] ? { up: true, status: 200, ms: 20 } : { up: false, status: null, ms: 5000, reason: "Connection refused" };
      }),
    };
  });

const app = (id: string, over: Partial<AppItem> = {}): AppItem => appItemSchema.parse({ id, name: id, url: `http://${id}.lan`, ...over });
const channel = (over: Record<string, unknown> = {}) => ({ id: "hook", name: "Hook", type: "webhook", enabled: true, url: "https://hook.test", ...over });
const alerting = (over: Record<string, unknown> = {}) => settingsSchema.parse({ statusChecks: true, statusInterval: 5, alerts: { enabled: true, confirmations: 2, channels: [channel()], ...over } });
const maintenance = (ids: string[], from: number, to: number) => ({
  id: "m", kind: "maintenance", title: "Disks", body: "", startsAt: new Date(from).toISOString(), endsAt: new Date(to).toISOString(), apps: ids,
});

type Running = { tick: () => Promise<void>; saved: () => Promise<void> };
let server: Running | null = null;

function forget() {
  const g = globalThis as Record<string, unknown>;
  (g.__ctrlcenterStatusHistory as { db?: { handle: DatabaseSync } } | undefined)?.db?.handle.close();
  for (const key of Object.keys(g)) if (key.startsWith("__ctrlcenter")) delete g[key];
  vi.resetModules();
}

// The first round runs as the server starts, as the poller's does.
async function start() {
  forget();
  answering();
  const { tick } = await import("./status-poller");
  const { log } = await import("./log");
  vi.spyOn(log, "warn").mockImplementation(() => undefined);
  vi.spyOn(log, "info").mockImplementation(() => undefined);
  server = { tick, saved: (await import("./alert-state")).alertStateSaved };
  await tick();
}
async function run(minutes: number) {
  for (let m = 0; m < minutes; m++) {
    pass(MIN);
    await server!.tick();
  }
}
async function stop() {
  await server!.saved();
  forget();
  server = null;
}
// Time passes for the clock on the wall and for the one that only counts, and
// setSystemTime puts the first of them right.
const pass = (ms: number) => {
  now += ms;
  vi.advanceTimersByTime(ms);
};
async function stopFor(ms: number, meanwhile: () => void = () => {}) {
  await stop();
  pass(ms);
  meanwhile();
  await start();
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ctrl-restart-"));
  vi.stubEnv("CONFIG_PATH", path.join(dir, "config.yaml"));
  vi.useFakeTimers({ toFake: ["Date", "performance"], now: (now = START) });
  settings = alerting();
  apps = [app("Plex"), app("Sonarr")];
  up = { Plex: true, Sonarr: true };
  [status, told, checks] = [200, [], []];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      if (status === 200) told.push(JSON.parse(String(init.body)).message as string);
      return new Response("", { status });
    })
  );
});
afterEach(async () => {
  if (server) await stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

const DOWN = "🔴 Plex is down: connection refused";
const recovered = (after: string) => `🟢 Plex recovered after about ${after}`;

// #1366: an app's recent checks go back 90 minutes, so after a longer stop
// nothing was known of one that was down: "is down" went out again, or no
// "recovered" at all.
describe("an app that was down when CtrlCenter stopped", () => {
  // Down, and said to be, before the stop.
  const downAtStop = async () => {
    await start();
    await run(10);
    up.Plex = false;
    await run(20);
    expect(told).toEqual([DOWN]);
    told = [];
  };

  for (const [what, off] of [["a short stop", 20 * MIN], ["a stop of hours", 3 * HOUR], ["a stop of days", 60 * HOUR]] as const) {
    it(`is said to be back after ${what}`, async () => {
      await downAtStop();
      await stopFor(off, () => (up.Plex = true));
      await run(10);
      expect(told).toEqual([expect.stringMatching(/^🟢 Plex recovered after about /)]);
      // Once, and later outages as ever.
      up.Plex = false;
      await run(15);
      expect(told.slice(1)).toEqual([DOWN]);
    });

    it(`isn't said to be down again after ${what}, and is said to be back when it is`, async () => {
      await downAtStop();
      await stopFor(off);
      await run(30);
      expect(told).toEqual([]);
      up.Plex = true;
      await run(5);
      expect(told).toEqual([expect.stringMatching(/^🟢 Plex recovered after about /)]);
    });
  }

  it("is told by how long the history says it was down", async () => {
    await downAtStop();
    await stopFor(3 * HOUR, () => (up.Plex = true));
    expect(told).toEqual([recovered("3 hr 15 min")]);
  });

  it("is known however seldom it's checked", async () => {
    apps = [app("Plex", { interval: 60 })];
    await start();
    up.Plex = false;
    await run(180);
    expect(told).toEqual([DOWN]);
    await stopFor(100 * MIN);
    await run(60);
    expect(told).toEqual([DOWN]);
    up.Plex = true;
    await run(60);
    expect(told.slice(1)).toEqual([recovered("5 hr 40 min")]);
  });

  // A server turned off at night stops its services just before CtrlCenter.
  it("with a failed check too few to have been told of, is neither back nor down in the morning", async () => {
    await start();
    await run(9);
    up.Plex = false;
    await run(1);
    await stopFor(9 * HOUR);
    // Still starting, so the first check fails, but it isn't the second.
    up.Plex = true;
    await run(30);
    expect(told).toEqual([]);
  });

  it("with too few failed checks before the stop is said to be down once enough fail after it, through another restart too", async () => {
    await start();
    await run(9);
    up.Plex = false;
    await run(1);
    await stopFor(9 * HOUR);
    expect(told).toEqual([]);
    await stopFor(2 * MIN);
    expect(told).toEqual([DOWN]);
    await run(30);
    expect(told).toEqual([DOWN]);
  });

  it("is still known at the second restart after a long stop", async () => {
    await downAtStop();
    await stopFor(5 * HOUR);
    await stopFor(MIN);
    await stopFor(4 * HOUR);
    await run(20);
    expect(told).toEqual([]);
    await stopFor(MIN, () => (up.Plex = true));
    expect(told).toEqual([recovered("9 hr 37 min")]);
  });

  it("isn't taken for down over an earlier blip in the same hour", async () => {
    await start();
    await run(8);
    // One failed check, up again, and one more before the stop: never two.
    up.Plex = false;
    await run(2);
    up.Plex = true;
    await run(5);
    up.Plex = false;
    await run(5);
    await stopFor(3 * HOUR);
    expect(told).toEqual([]);
    await run(5);
    expect(told).toEqual([DOWN]);
  });

  it("goes unsaid when it went down and came back while CtrlCenter was off", async () => {
    await start();
    await run(10);
    await stopFor(5 * HOUR);
    await run(20);
    expect(told).toEqual([]);
  });

  it("is said to be down when it went down while CtrlCenter was off", async () => {
    await start();
    await run(10);
    await stopFor(5 * HOUR, () => (up.Plex = false));
    await run(20);
    expect(told).toEqual([DOWN]);
  });

  it("goes unsaid when it was deleted, or paused, meanwhile", async () => {
    for (const gone of [[app("Sonarr")], [app("Plex", { monitor: false }), app("Sonarr")]]) {
      apps = [app("Plex"), app("Sonarr")];
      up.Plex = true;
      await downAtStop();
      await stopFor(5 * HOUR, () => ([apps, up.Plex] = [gone, true]));
      await run(30);
      expect(told).toEqual([]);
      await stop();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("goes by how it stands once its maintenance is over", async () => {
    await downAtStop();
    const window = () => (settings = { ...settings, statusAnnouncements: [maintenance(["Plex"], now, now + 3 * HOUR)] as Settings["statusAnnouncements"] });
    await stopFor(5 * HOUR, window);
    // Restarted once more, past the 90 minutes its recent checks go back.
    await run(100);
    await stopFor(MIN);
    await run(110);
    expect(told).toEqual([]);
    up.Plex = true;
    await run(5);
    expect(told).toEqual([expect.stringMatching(/^🟢 Plex recovered after about 8 hr/)]);
  });

  it("is said to be back when its check was put right meanwhile, and not down again when it wasn't", async () => {
    await downAtStop();
    await stopFor(5 * HOUR, () => (apps = [app("Plex", { url: "http://nas.lan:32400" }), app("Sonarr")]));
    await run(20);
    expect(told).toEqual([]);
    await stopFor(5 * HOUR, () => {
      apps = [app("Plex", { url: "http://nas.lan:32401" }), app("Sonarr")];
      up.Plex = true;
    });
    expect(told).toEqual([expect.stringMatching(/^🟢 Plex recovered after about 10 hr/)]);
  });

  it("is known in 3.8's history, which has none of what's been added since", async () => {
    await downAtStop();
    await stopFor(3 * HOUR, () => {
      const db = new DatabaseSync(path.join(dir, "status-history.db"));
      const added = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[])
        .map((t) => t.name)
        .filter((name) => !["buckets", "readings", "down_since", "outages", "meta"].includes(name));
      for (const name of added) db.exec(`DROP TABLE ${name}`);
      db.close();
      up.Plex = true;
    });
    expect(told).toEqual([recovered("3 hr 15 min")]);
  });

  it("is told only to the channels that take it", async () => {
    settings = alerting({ channels: [channel(), channel({ id: "other", url: "https://other.test", apps: ["Sonarr"] })] });
    await downAtStop();
    const calls = vi.mocked(fetch).mock.calls;
    const before = calls.length;
    await stopFor(3 * HOUR, () => (up.Plex = true));
    await run(5);
    expect(calls.slice(before).map((c) => c[0])).toEqual(["https://hook.test"]);
  });

  it("goes unsaid when alerts were switched off meanwhile", async () => {
    await downAtStop();
    await stopFor(3 * HOUR, () => {
      settings = alerting({ enabled: false });
      up.Plex = true;
    });
    await run(10);
    settings = alerting();
    await run(10);
    expect(told).toEqual([]);
  });

  it("is said once each when many come back at once", async () => {
    const ids = Array.from({ length: 40 }, (_, i) => `App ${i}`);
    apps = ids.map((id) => app(id, { url: "http://nas.lan" }));
    up = Object.fromEntries(ids.map((id) => [id, false]));
    await start();
    await run(10);
    expect(told).toHaveLength(40);
    told = [];
    await stopFor(8 * HOUR, () => (up = Object.fromEntries(ids.map((id) => [id, true]))));
    await run(30);
    expect(told.map((t) => t.replace(/ recovered after about .*/, "")).sort()).toEqual(ids.map((id) => `🟢 ${id}`).sort());
  });

  // A history that can't be written says it's down long after it was: after
  // every restart, "recovered after about 3 days".
  it("isn't taken from a history that can't be written to", async () => {
    await downAtStop();
    await stop();
    const file = path.join(dir, "status-history.db");
    const db = new DatabaseSync(file);
    db.exec("PRAGMA journal_mode = DELETE; PRAGMA user_version = 1;");
    db.close();
    pass(3 * HOUR);
    up.Plex = true;
    vi.doMock("./status-history/db", async (original) => ({
      ...(await original<typeof import("./status-history/db")>()),
      openHistoryDb: () => {
        throw new Error("attempt to write a readonly database");
      },
    }));
    try {
      await start();
      await run(10);
      expect(told).toEqual([]);
    } finally {
      vi.doUnmock("./status-history/db");
    }
  });

  // #875's, across a stop: the channel was never told it was down.
  for (const [how, answer] of [["refused it", 404], ["couldn't be reached", 503]] as const) {
    const missedAtStop = async () => {
      status = answer;
      await start();
      up.Plex = false;
      await run(20);
      expect(told).toEqual([]);
    };

    it(`is told of once, as over, when the channel ${how} before the stop`, async () => {
      await missedAtStop();
      await stopFor(3 * HOUR, () => ([up.Plex, status] = [true, 200]));
      await run(10);
      expect(told).toEqual([expect.stringMatching(/^🟢 Plex was down from .* to /)]);
    });

    it(`is told of once, as down, when the channel ${how} before the stop`, async () => {
      await missedAtStop();
      await stopFor(30 * HOUR, () => (status = 200));
      await run(10);
      expect(told).toEqual([DOWN]);
      up.Plex = true;
      await run(5);
      expect(told.slice(1)).toEqual([expect.stringMatching(/^🟢 Plex recovered after about /)]);
    });

    it(`is told of when the channel ${how} before the stop and answers a while after it`, async () => {
      await missedAtStop();
      await stopFor(3 * HOUR, () => (status = 503));
      await run(15);
      status = 200;
      await run(10);
      expect(told).toEqual([DOWN]);
    });
  }
});

// The orders nobody thought of: outages, restarts and stops of up to a day
// drawn at random, from a seed each.
describe("what a channel is told over days of outages and stops (#1366)", () => {
  // One seed's two days or so. What it was told that it shouldn't have been,
  // or wasn't that it should.
  async function days(seed: number, failing: boolean): Promise<string[]> {
    let n = seed * 7919 + 1;
    const draw = () => (n = (n * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    const trail: string[] = [];
    const note = (what: string) => trail.push(`${new Date(now).toISOString().slice(8, 16)} ${what}`);
    const wrong: string[] = [];
    // The failed checks in a row, one from before a long stop not counting
    // with those after it, and what the channel last heard of each app.
    const failed: Record<string, number[]> = { Plex: [], Sonarr: [] };
    const last: Record<string, string> = {};
    const read = () => {
      for (const { id, at } of checks.splice(0)) {
        const alone = failed[id].length === 1 && at - failed[id][0] > 90 * MIN;
        failed[id] = up[id] ? [] : [...(alone ? [] : failed[id]), at];
      }
      for (const text of told.splice(0)) {
        const id = text.includes("Plex") ? "Plex" : "Sonarr";
        const what = text.includes("is down") ? "down" : text.includes("was down") ? "was down" : "up";
        note(`told ${id} ${what}`);
        // A channel that failed may have missed what came between.
        if (what === "down" && last[id] === "down" && !failing) wrong.push(`${id} was said to be down twice`);
        if (what === "down" && failed[id].length < 2) wrong.push(`${id} was said to be down after ${failed[id].length} failed checks`);
        if (what === "up" && last[id] !== "down" && !failing) wrong.push(`${id} was said to be back, and never down`);
        // "Plex was down from … to …" is of an outage that's over, whatever began since.
        if (what !== "was down" || up[id]) last[id] = what;
      }
    };
    await start();
    for (let i = 0; i < 40; i++) {
      const r = draw();
      if (r < 0.45) {
        const id = draw() < 0.5 ? "Plex" : "Sonarr";
        note(`${id} ${(up[id] = !up[id]) ? "up" : "down"}`);
      } else if (r < 0.6 && failing) note(`answers ${(status = draw() < 0.4 ? 200 : draw() < 0.5 ? 404 : 503)}`);
      else if (r < 0.85) {
        const off = Math.round(draw() < 0.4 ? draw() * 4 : draw() * draw() * 1440) * MIN;
        note(`off for ${off / MIN} min`);
        await stopFor(off, () => draw() < 0.3 && (up.Plex = !up.Plex));
        note(`on, Plex ${up.Plex ? "up" : "down"}`);
        read();
      }
      const minutes = Math.floor(draw() * draw() * 150);
      for (let m = 0; m < minutes; m++) {
        await run(1);
        read();
      }
    }
    // Put right, and tested, it's told how things stand.
    status = 200;
    const { sendTestAlert } = await import("./alerts");
    await run(15);
    if (failing) await sendTestAlert(settings.alerts, "hook");
    told = told.filter((t) => !t.includes("test alert"));
    await run(15);
    read();
    for (const id of ["Plex", "Sonarr"]) if ((last[id] === "down") !== !up[id]) wrong.push(`${id} is ${up[id] ? "up" : "down"}, and was last said to be ${last[id] ?? "nothing"}`);
    await stop();
    fs.rmSync(dir, { recursive: true, force: true });
    return wrong.map((w) => `seed ${seed}: ${w} (${trail.join(", ")})`);
  }

  for (const [what, failing] of [["that takes every alert", false], ["that fails now and then", true]] as const) {
    it(`to a channel ${what}`, async () => {
      const wrong: string[] = [];
      for (let seed = 1; seed <= 8; seed++) {
        up = { Plex: true, Sonarr: true };
        [status, told, checks] = [200, [], []];
        wrong.push(...(await days(seed, failing)));
      }
      expect(wrong).toEqual([]);
    }, 120_000);
  }
});

// #1360: a restart gave a push check a whole interval from the start, so one
// restarted once a day never said that a daily job had stopped.
describe("a push check, on a server that stops", () => {
  const DAY = 24 * HOUR;
  const LATE = "🔴 Backup is down: ping overdue";
  const NONE = "🔴 Backup is down: no ping yet";
  const FAILED = "🔴 Backup is down: its job said it failed";
  const backup = (over: Partial<AppItem> = {}) => app("Backup", { url: "", checkType: "push", pushToken: "secret-token", interval: 1440, ...over });
  // The job calls the push URL, and gets no answer while CtrlCenter is off.
  async function call(query = "") {
    if (!server) return;
    const { GET } = await import("@/app/api/push/[token]/route");
    const res = await GET(request(`/api/push/secret-token${query}`), params({ token: "secret-token" }));
    expect(res.status).toBe(200);
  }
  async function reads() {
    const { checkApp } = await import("./status-check");
    const r = await checkApp(apps[0], { intervalMinutes: settings.statusInterval });
    return r.pending ? "waiting" : r.up ? "up" : r.reason;
  }
  const until = async (at: number) => run(Math.round((at - now) / MIN));

  // From 21:00 on the first day: `d` days on, at that time of day.
  const at = (d: number, hour: number, min = 0) => Date.UTC(2026, 11, 14 + d, hour, min);
  beforeEach(() => {
    apps = [backup()];
    vi.setSystemTime((now = at(0, 21)));
  });
  // Its job has called at 2:00, and all is well.
  const calledAtTwo = async () => {
    await start();
    await until(at(1, 2));
    await call();
    await run(10);
    expect(await reads()).toBe("up");
  };

  it("is said to be down when its job stops, though the server restarts every day", async () => {
    await calledAtTwo();
    await until(at(1, 20));
    await stopFor(MIN);
    await until(at(2, 1, 59));
    expect(told).toEqual([]);
    await run(15);
    expect(told).toEqual([LATE]);
    for (let d = 2; d < 5; d++) {
      await until(at(d, 20));
      await stopFor(MIN);
      expect(await reads()).toBe("Ping overdue");
    }
    await call();
    await run(5);
    expect(told).toEqual([LATE, expect.stringMatching(/^🟢 Backup recovered after about /)]);
  });

  // Until `end`, with the job calling at each of `calls`, and the server off
  // from each of `stops` for as many minutes. Returns when each start was.
  async function live(end: number, calls: number[], stops: [number, number][]): Promise<number[]> {
    const starts: number[] = [];
    while (now < end) {
      const stopped = stops.find(([from]) => from === now);
      if (stopped) {
        await stopFor(stopped[1] * MIN);
        starts.push(now);
      } else await run(1);
      if (calls.includes(now)) await call();
    }
    return starts;
  }

  it("isn't, while its job calls, whenever the server restarts", async () => {
    await start();
    const calls = [1, 2, 3, 4, 5, 6].map((d) => at(d, 2));
    await live(at(6, 12), calls, [[at(1, 20), 1], [at(2, 1, 58), 1], [at(3, 2), 1], [at(4, 1, 30), 45], [at(4, 20), 720], [at(6, 2, 1), 1]]);
    expect([await reads(), told]).toEqual(["up", []]);
  });

  // The orders nobody thought of: an hourly job, a minute early or late, that
  // stops for good or doesn't, and a server that stops at random.
  it("is told of once a run is missed while the server's on, and never before", async () => {
    const wrong: string[] = [];
    for (let seed = 1; seed <= 8; seed++) {
      let n = seed * 7919 + 1;
      const draw = () => (n = (n * 1664525 + 1013904223) >>> 0) / 2 ** 32;
      apps = [backup({ interval: 60 })];
      vi.setSystemTime((now = at(0, 21)));
      told = [];
      const [first, end] = [now + 30 * MIN, now + 36 * HOUR];
      const lives = Math.floor(draw() * 36) + 1;
      const calls = Array.from({ length: lives }, (_, i) => first + i * HOUR + Math.floor(draw() * 2) * MIN);
      const stops: [number, number][] = [];
      for (let t = first + 5 * MIN; t < end - HOUR; ) {
        const off = Math.ceil(draw() < 0.6 ? draw() * 3 : draw() * 200);
        stops.push([t, off]);
        t += (off + 1 + Math.floor(draw() * draw() * 600)) * MIN;
      }
      await start();
      const starts = await live(end, calls, stops);
      // The last call that was heard, and the first run since that was due with
      // the server on a while before and after.
      const on = (from: number, to: number) => !stops.some(([s], i) => s <= to && starts[i] >= from);
      const heard = calls.filter((c) => on(c, c)).at(-1) ?? first;
      const dues = Array.from({ length: 40 }, (_, k) => heard + (k + 1) * HOUR).filter((d) => d > calls.at(-1)! + 3 * MIN);
      const missed = dues.some((d) => d < end - 15 * MIN && on(d - 3 * MIN, d + 2 * MIN));
      const maybe = dues.some((d) => d < end && on(d - MIN, d + MIN));
      const downs = told.filter((t) => t === LATE).length;
      if (told.length !== downs || downs > (maybe ? 1 : 0) || (missed && downs === 0))
        wrong.push(`seed ${seed}: last call ${new Date(calls.at(-1)!).toISOString()}, ${missed ? "missed" : maybe ? "maybe" : "not missed"}, told ${told.join(", ") || "nothing"}`);
      await stop();
      fs.rmSync(dir, { recursive: true, force: true });
    }
    expect(wrong).toEqual([]);
  }, 60_000);

  it("isn't for a run that was due while the server was off, until the next is missed", async () => {
    await calledAtTwo();
    await until(at(2, 1, 50));
    await stopFor(40 * MIN);
    await until(at(3, 1, 59));
    expect(await reads()).toBe("up");
    await stopFor(MIN);
    await run(2);
    expect(told).toEqual([]);
    await run(15);
    expect(told).toEqual([]);
    await until(at(4, 1, 59));
    expect(await reads()).toBe("up");
    await run(15);
    expect(told).toEqual([LATE]);
  });

  // The interval is the longest its job may go without calling, not the time
  // it calls at.
  for (const [what, every, off] of [
    ["calls more often than its interval", 45, 285],
    ["is a minute late each time", 61, 1185],
    ["starts over with the machine", 60, 200],
  ] as const) {
    it(`isn't for a job that ${what}, however long the server was off`, async () => {
      apps = [backup({ interval: 60 })];
      await start();
      await call();
      const last = now;
      await run(10);
      const from = what.startsWith("starts over") ? now + off * MIN : last;
      await stopFor(off * MIN);
      const calls = Array.from({ length: 60 }, (_, i) => from + (i + 1) * every * MIN).filter((t) => t > now);
      await live(calls[3] - 5 * MIN, calls, []);
      expect([await reads(), told]).toEqual(["up", []]);
    });
  }

  it("isn't after days off, until a whole interval has passed since", async () => {
    await calledAtTwo();
    await stopFor(4 * DAY);
    await until(at(6, 2, 10));
    expect([await reads(), told]).toEqual(["up", []]);
    await run(15);
    expect(told).toEqual([LATE]);
  });

  it("has that interval once, however many restarts come within it", async () => {
    await calledAtTwo();
    await until(at(2, 1, 50));
    await stopFor(40 * MIN);
    for (const hour of [8, 14, 20]) {
      await until(at(2, hour));
      await stopFor(MIN);
    }
    await until(at(3, 2, 30));
    expect([await reads(), told]).toEqual(["up", []]);
    await run(15);
    expect(told).toEqual([LATE]);
  });

  // Each start can be when the interval from the last one ends (review of #1360).
  for (const [what, last, off, minutes] of [
    ["is off every night, with the job due as it starts", at(1, 7, 1), at(1, 23), [480, 483, 481, 485, 480]],
    ["restarts every night as the job is due", at(1, 4), at(2, 4), [1, 1, 1, 1, 1]],
    ["was off for a run, and restarts every night as it came back", at(1, 3, 30), at(2, 3), [60, 1, 1, 1, 1]],
  ] as const) {
    it(`is told of within days when its job stops, on a server that ${what}`, async () => {
      await start();
      await until(last);
      await call();
      for (const [i, m] of minutes.entries()) {
        const back = i === 0 ? off : off + i * DAY + (minutes[0] - m) * MIN;
        await until(back);
        await stopFor(m * MIN);
        if (i === 0) expect([await reads(), told]).toEqual(["up", []]);
      }
      await run(15);
      expect(told).toEqual([LATE]);
    }, 20_000);
  }

  // A small computer with no clock of its own starts at about the time it
  // stopped, and is put right once it has a network.
  it("isn't when the clock was behind at the start, for a run that was due while the server was off", async () => {
    await calledAtTwo();
    await until(at(1, 23));
    await stop();
    vi.advanceTimersByTime(8 * HOUR);
    vi.setSystemTime(now + 2 * MIN);
    await start();
    vi.setSystemTime((now += 8 * HOUR));
    await run(30);
    expect([await reads(), told]).toEqual(["up", []]);
    await until(at(3, 2));
    await call();
    await run(10);
    expect([await reads(), told]).toEqual(["up", []]);
  });

  it("is back with its job's next call when the clock was ahead at the start", async () => {
    await calledAtTwo();
    await until(at(2, 2, 30));
    expect(told).toEqual([LATE]);
    await stop();
    vi.setSystemTime(now + 2 * HOUR);
    await start();
    vi.setSystemTime(now);
    await run(5);
    expect(await reads()).toBe("Ping overdue");
    await call();
    expect(await reads()).toBe("up");
    await run(10);
    expect(told).toEqual([LATE, expect.stringMatching(/^🟢 Backup recovered after about /)]);
  });

  it("is when its run was missed just before the restart, and not checked yet", async () => {
    settings = { ...alerting(), statusInterval: 60 };
    await calledAtTwo();
    // The checks are on the half hour.
    await until(at(1, 14, 30));
    await stopFor(MIN);
    await until(at(2, 2, 5));
    expect(told).toEqual([]);
    await stopFor(MIN);
    expect(await reads()).toBe("Ping overdue");
    await run(60);
    expect(told).toEqual([LATE]);
  });

  it("is when its job said it failed, though the server stops at once", async () => {
    await calledAtTwo();
    await until(at(2, 2));
    await call("?status=down");
    await stopFor(MIN);
    expect(await reads()).toBe("Its job said it failed");
    await run(10);
    expect(told).toEqual([FAILED]);
    await stopFor(5 * HOUR);
    expect(await reads()).toBe("Its job said it failed");
    await call();
    await run(5);
    expect(told).toEqual([FAILED, expect.stringMatching(/^🟢 Backup recovered/)]);
  });

  it("is back when its job called just before the stop", async () => {
    await calledAtTwo();
    await until(at(2, 4));
    expect(told).toEqual([LATE]);
    await call();
    for (const off of [MIN, 3 * HOUR]) {
      await stopFor(off);
      expect(await reads()).toBe("up");
    }
    expect(told).toEqual([LATE, expect.stringMatching(/^🟢 Backup recovered/)]);
  });

  it("stays down until its job calls, given longer meanwhile or not", async () => {
    await calledAtTwo();
    await until(at(2, 4));
    await stopFor(3 * HOUR, () => (apps = [backup({ interval: 10080 })]));
    await run(60);
    expect(await reads()).toBe("Ping overdue");
    expect(told).toEqual([LATE]);
  });

  it("isn't said to have failed again after a restart, once its job has called since", async () => {
    await calledAtTwo();
    await call("?status=down");
    await run(10);
    await call();
    await run(10);
    told = [];
    await stopFor(MIN);
    await run(10);
    expect([await reads(), told]).toEqual(["up", []]);
  });

  it("says when it was last pinged after a restart, and when the next is due", async () => {
    await calledAtTwo();
    const readings = async () => (await import("./push")).pushReadings(apps, 5);
    const one = await readings();
    expect(one).toEqual({ Backup: { last: at(1, 2), due: at(2, 2) } });
    await stopFor(MIN);
    expect(await readings()).toEqual(one);
    // Due while it was off: it has a whole interval from the start.
    await stopFor(26 * HOUR);
    expect(await readings()).toEqual({ Backup: { last: at(1, 2), due: now + DAY } });
  });

  // 3.8 kept no calls.
  const from38 = () => {
    const db = new DatabaseSync(path.join(dir, "status-history.db"));
    db.exec("DROP TABLE IF EXISTS push_calls; DELETE FROM meta WHERE key = 'pushCallsSince'");
    db.close();
  };
  it("has a whole interval from the first start after 3.8, and no more at the next", async () => {
    await calledAtTwo();
    await until(at(1, 12));
    await stopFor(MIN, from38);
    await until(at(1, 20));
    await stopFor(MIN);
    await until(at(2, 11, 59));
    expect([await reads(), told]).toEqual(["up", []]);
    await run(15);
    expect(told).toEqual([NONE]);
    await stopFor(MIN);
    expect(await reads()).toBe("No ping yet");
  });

  it("goes by the checks an older version made meanwhile, which keeps no calls", async () => {
    const older = (up: number) => {
      const db = new DatabaseSync(path.join(dir, "status-history.db"));
      expect(db.prepare("PRAGMA user_version").get()).toEqual({ user_version: 1 });
      db.prepare("INSERT INTO readings (app, t, up, maint) VALUES ('Backup', ?, ?, 0)").run(now - MIN, up);
      if (!up) db.prepare("INSERT INTO down_since (app, since, reason) VALUES ('Backup', ?, 'No ping yet')").run(now - MIN);
      else db.exec("DELETE FROM down_since");
      db.close();
    };
    await calledAtTwo();
    await until(at(2, 2));
    await call("?status=down");
    await run(10);
    told = [];
    await stopFor(DAY, () => older(1));
    expect(await reads()).toBe("up");
    await until(at(4, 2));
    await call();
    await run(5);
    await stopFor(3 * DAY, () => older(0));
    expect(await reads()).not.toBe("up");
  });

  // #1373: its wait began again at each start, and never ended on a server
  // that restarts every day.
  it("waits for the first ping of a job that never comes from when it was added, whatever restarts there are", async () => {
    apps = [backup()];
    await start();
    await run(3);
    for (const hours of [12, 11]) {
      pass(hours * HOUR);
      await server!.tick();
      await stopFor(MIN);
      expect(await reads()).toBe("waiting");
    }
    await run(65);
    expect(await reads()).toBe("No ping yet");
    await stopFor(MIN);
    expect(await reads()).toBe("No ping yet");
  });

  it("gives a job whose first ping was due during a stop an hour from the start, once", async () => {
    apps = [backup()];
    await start();
    await run(3);
    // The table as a nightly of December made it.
    await stopFor(2 * MIN, () => {
      const db = new DatabaseSync(path.join(dir, "status-history.db"));
      db.exec("ALTER TABLE push_calls DROP COLUMN first");
      db.close();
    });
    await run(3);
    await stopFor(2 * DAY);
    expect(await reads()).toBe("waiting");
    await run(55);
    expect(await reads()).toBe("waiting");
    await run(10);
    expect(await reads()).toBe("No ping yet");
    await stopFor(2 * DAY);
    expect(await reads()).toBe("No ping yet");
  });

  it("waits for its first ping from when it's checked again, after being switched off", async () => {
    for (const off of [() => (apps = [backup({ monitor: false })]), () => (settings = { ...settings, statusChecks: false })]) {
      apps = [backup()];
      await start();
      await run(3);
      off();
      await run(3);
      await stopFor(3 * DAY);
      apps = [backup()];
      settings = { ...settings, statusChecks: true };
      await run(55);
      expect(await reads()).toBe("waiting");
      await stop();
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir);
    }
  });

  it("isn't left waiting for its first ping by a clock that's put back", async () => {
    apps = [backup()];
    pass(30 * DAY);
    await start();
    await run(3);
    vi.setSystemTime((now -= 30 * DAY));
    await run(24 * 60 + 70);
    expect(await reads()).toBe("No ping yet");
  });

  it("waits for its first ping when it's checked another way in between, and is forgotten with its app", async () => {
    const kept = () => {
      const db = new DatabaseSync(path.join(dir, "status-history.db"));
      const rows = db.prepare("SELECT app FROM push_calls").all();
      db.close();
      return rows.length;
    };
    await calledAtTwo();
    expect(kept()).toBe(1);
    apps = [app("Backup")];
    up.Backup = true;
    await run(5);
    expect(kept()).toBe(0);
    apps = [backup()];
    await stopFor(MIN);
    expect(await reads()).toBe("waiting");
    await call();
    await run(5);
    expect(kept()).toBe(1);
    apps = [app("Plex")];
    await run(20);
    expect(kept()).toBe(0);
    expect(told).toEqual([]);
  });

  it("has a whole interval from each start when nothing can be kept", async () => {
    await calledAtTwo();
    const db = () =>
      vi.doMock("./status-history/db", async (original) => ({
        ...(await original<typeof import("./status-history/db")>()),
        openHistoryDb: () => {
          throw new Error("attempt to write a readonly database");
        },
      }));
    await until(at(1, 12));
    await stopFor(MIN, () => {
      const file = new DatabaseSync(path.join(dir, "status-history.db"));
      file.exec("PRAGMA journal_mode = DELETE");
      file.close();
      db();
    });
    try {
      await until(at(2, 2));
      await call();
      await run(5);
      await stopFor(MIN);
      await run(60);
      expect([await reads(), told]).toEqual(["up", []]);
    } finally {
      vi.doUnmock("./status-history/db");
    }
  });
});
