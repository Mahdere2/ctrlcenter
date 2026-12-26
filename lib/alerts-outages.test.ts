// What a channel is left believing after hours of outages, its own among
// them (#875). Twice a review found an alert that went out untrue by an
// order of events nobody had thought of, so these are drawn at random, from
// a seed each: apps going down and coming back, an integration's warning,
// the channel refusing or failing, tests, and the channel switched off.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { alertStateSaved, resetAlertState } from "./alert-state";
import { dispatchAlerts, pendingDeliveries, processAlerts, retryDeliveries, sendTestAlert } from "./alerts";
import { log } from "./log";
import { alertsSchema } from "./schema";

const MIN = 60_000;
const START = Date.UTC(2027, 0, 15, 8);
const SEEDS = 150;
const apps = [
  { id: "a", name: "Alpha", url: "" },
  { id: "b", name: "Beta", url: "" },
];
const nas = { kind: "integration" as const, id: "nas", name: "TrueNAS", url: "" };

let dir: string;
let status: number;
let got: string[];
const forgetApps = () => delete (globalThis as { __ctrlcenterAlertState?: unknown }).__ctrlcenterAlertState;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ctrl-outages-"));
  vi.stubEnv("CONFIG_PATH", path.join(dir, "config.yaml"));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.spyOn(log, "warn").mockImplementation(() => undefined);
  vi.spyOn(log, "info").mockImplementation(() => undefined);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      if (status === 200) got.push(JSON.parse(String(init.body)).message as string);
      return new Response("", { status });
    })
  );
});
afterEach(async () => {
  await alertStateSaved();
  resetAlertState();
  forgetApps();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

// Seven hours by the minute, then the channel put right and tested. Returns
// what it's wrong about, with what happened when.
async function outages(seed: number, switched: boolean): Promise<string[]> {
  await alertStateSaved();
  resetAlertState();
  forgetApps();
  fs.rmSync(path.join(dir, "alert-state.json"), { force: true });
  let n = seed * 7919 + 1;
  const chance = (p: number) => (n = (n * 1664525 + 1013904223) >>> 0) / 2 ** 32 < p;
  const up: Record<string, boolean> = { a: true, b: true };
  const trail: string[] = [];
  let [now, on, warning] = [START, true, false];
  status = 200;
  got = [];
  const config = () =>
    alertsSchema.parse({ enabled: true, confirmations: 1, channels: [{ id: "hook", name: "Hook", type: "webhook", enabled: on, url: "https://hook.test" }] });
  const minute = async (check: boolean) => {
    if (check) await processAlerts(apps.map(({ id }) => ({ id, up: up[id] })), apps, config(), new Map(apps.map(({ id }) => [id, 0])));
    await retryDeliveries(config(), 5, now);
  };
  await minute(true);
  for (let m = 1; m <= 420; m++) {
    vi.setSystemTime((now += MIN));
    const note = (what: string) => trail.push(`${m} ${what}`);
    if (chance(0.02)) note(`answers ${(status = chance(0.5) ? 200 : chance(0.4) ? 401 : chance(0.5) ? 503 : 429)}`);
    for (const { id } of apps) if (chance(0.015)) note(`${id} ${(up[id] = !up[id]) ? "up" : "down"}`);
    // Switched off with some still being tried, it drops those (#655).
    if (switched && chance(0.01) && (!on || (await pendingDeliveries()).every((p) => p.kept))) note(`channel ${(on = !on) ? "on" : "off"}`);
    if (on && chance(0.01)) {
      note((warning = !warning) ? "pool bad" : "pool fine");
      const event = { id: "nas|pool|", type: warning ? ("warning" as const) : ("cleared" as const), detail: warning ? "Pool is degraded" : "Pool is healthy" };
      await dispatchAlerts(config(), [{ event, subject: nas }], now);
    }
    if (chance(0.004)) await sendTestAlert(config(), "hook");
    await minute(m % 5 === 0);
  }
  [status, on] = [200, true];
  await sendTestAlert(config(), "hook");
  for (let i = 0; i < 12; i++) {
    vi.setSystemTime((now += MIN));
    await minute(i % 5 === 0);
  }
  const wrong = (await pendingDeliveries()).map((p) => `still waiting: ${p.title}`);
  for (const { id, name } of apps) {
    // A note, "Alpha was down from … to …", is of an outage that's over.
    const last = got.findLast((t) => t.includes(name) && (up[id] || !t.includes("was down"))) ?? "";
    if (last.includes("is down") === up[id]) wrong.push(`${name} is ${up[id] ? "up" : "down"}, and was last told of as "${last}"`);
  }
  const last = got.findLast((t) => t.includes("TrueNAS")) ?? "";
  if (last.includes("degraded") !== warning) wrong.push(`the pool is ${warning ? "bad" : "fine"}, and was last told of as "${last}"`);
  return wrong.map((w) => `seed ${seed}: ${w} (${trail.join(", ")})`);
}

describe("a channel's last word on each thing is how it stands (#875)", () => {
  for (const [what, switched] of [
    ["when it fails and comes back", false],
    ["when it's switched off and on too", true],
  ] as const) {
    it(what, async () => {
      const wrong: string[] = [];
      for (let seed = 1; seed <= SEEDS; seed++) wrong.push(...(await outages(seed, switched)));
      expect(wrong).toEqual([]);
    }, 60_000);
  }
});
