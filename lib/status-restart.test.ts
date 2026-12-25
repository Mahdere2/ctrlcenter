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
vi.mock("./status-check", async (original) => {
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

type Running = { tick: () => Promise<void>; push: typeof import("./push"); saved: () => Promise<void> };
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
  const { tick } = await import("./status-poller");
  const { log } = await import("./log");
  vi.spyOn(log, "warn").mockImplementation(() => undefined);
  vi.spyOn(log, "info").mockImplementation(() => undefined);
  server = { tick, push: await import("./push"), saved: (await import("./alert-state")).alertStateSaved };
  await tick();
}
async function run(minutes: number) {
  for (let m = 0; m < minutes; m++) {
    vi.setSystemTime((now += MIN));
    await server!.tick();
  }
}
async function stop() {
  await server!.saved();
  forget();
  server = null;
}
const pass = (ms: number) => vi.setSystemTime((now += ms));
async function stopFor(ms: number, meanwhile: () => void = () => {}) {
  await stop();
  pass(ms);
  meanwhile();
  await start();
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ctrl-restart-"));
  vi.stubEnv("CONFIG_PATH", path.join(dir, "config.yaml"));
  vi.useFakeTimers({ toFake: ["Date"], now: (now = START) });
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
