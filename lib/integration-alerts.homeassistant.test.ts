import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { acceptWebSocket } from "../scripts/fake-services.mjs";
import { configSchema } from "./schema";
import type { MonitorEntry } from "./monitor";
import type { HaEntity, HaEntry, HaNotification, HaRepair, HomeAssistantSnapshot } from "./services/homeassistant";
import { forgetHaReadings, getHomeAssistantSnapshot, haEntityNow, haListed } from "./services/homeassistant";
import { alertStateSaved, resetAlertState } from "./alert-state";
import {
  CONDITION_READERS,
  checkIntegrationAlerts,
  evaluateHealth,
  mergeEvents,
  resetCountedSnapshots,
  type ConditionReading,
  type HealthState,
  type ReaderContext,
} from "./integration-alerts";

// Home Assistant's alerts (#651): it isn't running normally or can't be
// read, a repair, a notification, an integration that can't set up, an
// entity that stays unavailable. Each is sent for what's already there when
// its switch goes on, as Unraid's are, and says what it is.
vi.mock("./log", async (original) => ({
  ...(await original<typeof import("./log")>()),
  log: { warn: vi.fn(), info: vi.fn() },
  errorReason: (e: unknown) => String(e),
}));
vi.mock("./alerts", async (original) => ({
  ...(await original<typeof import("./alerts")>()),
  dispatchAlerts: vi.fn(async () => {}),
}));
// What the latest reading listed, which the client keeps.
vi.mock("./services/homeassistant", async (original) => ({
  ...(await original<typeof import("./services/homeassistant")>()),
  haListed: vi.fn(() => null),
  haEntityNow: vi.fn(() => null),
}));

const MIN = 60_000;
const snap = (over: Partial<HomeAssistantSnapshot> = {}): HomeAssistantSnapshot => ({
  version: "2026.12.2",
  location: "Home",
  state: "RUNNING",
  recoveryMode: false,
  safeMode: false,
  entities: { total: 100, unavailable: 0, unknown: 0 },
  domains: [],
  unavailable: [],
  unknown: [],
  automations: { total: 0, on: 0, unavailable: 0 },
  automationsOff: [],
  updates: [],
  updateCount: 0,
  batteries: [],
  lowBatteries: 0,
  repairs: [],
  repairCounts: { red: 0, amber: 0 },
  notifications: [],
  notificationCount: 0,
  integrations: { total: 10, failed: 0, retrying: 0, unloadFailed: 0, troubled: [] },
  ...over,
});
const repair = (id: string, title: string, severity: HaRepair["severity"] = "error"): HaRepair => ({ id, domain: "x", integration: "X", severity, title, at: null, breaksIn: null });
const notice = (id: string, title: string, message = ""): HaNotification => ({ id, title, message, at: null });
const gone = (id: string, name: string): HaEntity => ({ id, name, state: "unavailable", since: null });
const entry = (id: string, integration: string, title: string, state: HaEntry["state"], reason = ""): HaEntry => ({
  id,
  domain: "x",
  integration,
  entry: title,
  name: title ? `${title} (${integration})` : integration,
  state,
  reason,
});

describe("Home Assistant's conditions", () => {
  const read = (condition: string, s: HomeAssistantSnapshot, ctx?: ReaderContext) =>
    (CONDITION_READERS.homeassistant as Record<string, (d: HomeAssistantSnapshot, ctx?: ReaderContext) => ConditionReading | null>)[condition](s, ctx);
  const items = (r: ConditionReading | null) => Object.fromEntries(r?.items ?? []);
  const ctx = (alertAfter?: Record<string, number>, now = Date.now()): ReaderContext => ({
    integration: { type: "homeassistant", alertAfter, id: "ha" },
    known: () => false,
    now,
  });

  it("says what each is: a repair and its severity, a notification and its message", () => {
    const s = snap({
      repairs: [repair("automation/blinds", "Automation Morning blinds failed to set up")],
      repairCounts: { red: 1, amber: 0 },
      notifications: [notice("leak", "Water leak", "Check under the washer.")],
      notificationCount: 1,
    });
    expect(items(read("repair", s, ctx()))).toEqual({
      "automation/blinds": { bad: true, text: "Repair (error): Automation Morning blinds failed to set up", fact: { label: "X", value: "Error" }, rank: 1 },
    });
    // Its message in its text too, which is all a channel without the
    // report's rows sends (#651's review), cut to fit a title there.
    expect(items(read("notification", s, ctx()))).toEqual({
      leak: { bad: true, text: "Notification: Water leak. Check under the washer.", fact: { label: "Water leak", value: "Check under the washer." } },
    });
    const long = read("notification", snap({ notifications: [notice("leak", "Leak sensor", `Water detected under the kitchen sink. ${"Check it. ".repeat(40)}`)], notificationCount: 1 }), ctx())!;
    const said = long.items.get("leak") as { text: string; fact: { value: string } };
    expect(said.text).toMatch(/^Notification: Leak sensor\. Water detected under the kitchen sink\. .*…$/);
    expect(said.fact.value.length).toBeGreaterThan(300);
    // Events, each sent at the first reading that sees it.
    expect([read("repair", s, ctx())!.atOnce, read("notification", s, ctx())!.atOnce]).toEqual([true, true]);
  });

  it("clears without claiming why: a repair gone may not be raised again yet", () => {
    const r = read("repair", snap(), ctx())!;
    expect(r.gone!("Repair (critical): Z-Wave needs updating", "x/z")).toBe("no longer on Home Assistant's Repairs page: Z-Wave needs updating");
    expect(read("notification", snap(), ctx())!.gone!("Notification: Water leak. Check it.", "leak")).toBe(
      "no longer shown in Home Assistant (dismissed, or Home Assistant restarted): Water leak. Check it."
    );
  });

  // #651's second try-out: four colons deep, and "resolved" for one removed.
  it("says an integration that can't set up in one sentence, and whether one gone is back or removed", () => {
    const s = snap({ integrations: { total: 10, failed: 1, retrying: 0, unloadFailed: 0, troubled: [entry("e1", "Try tools", "Shed hub", "failed", "Connection refused")] } });
    const r = read("integration", s, ctx())!;
    expect(items(r)).toEqual({ e1: { bad: true, text: "Shed hub (Try tools) didn't set up: Connection refused", fact: { label: "Shed hub (Try tools)", value: "Didn't set up" }, rank: 0 } });
    vi.mocked(haListed).mockReturnValueOnce(true);
    expect(r.gone!("Shed hub (Try tools) didn't set up: Connection refused", "e1")).toBe("Shed hub (Try tools) is no longer failing");
    vi.mocked(haListed).mockReturnValueOnce(false);
    expect(r.gone!("Shed hub (Try tools) didn't set up: Connection refused", "e1")).toBe("Shed hub (Try tools) was removed from Home Assistant");
    expect(r.gone!("Shed hub (Try tools) can't set up, and Home Assistant keeps retrying: x", "e1")).toBe("Shed hub (Try tools) is no longer failing, or was removed");
  });

  // #651's second try-out: entities gone at a restart read "no longer
  // unavailable". And #651's review: one unknown now isn't available.
  it("says an entity gone from Home Assistant is, not that it's available, nor one without a value yet", () => {
    const r = read("unavailable", snap({ unavailable: [gone("sensor.garage", "Garage door")], entities: { total: 100, unavailable: 1, unknown: 0 } }), ctx())!;
    expect(r.holdMs).toBe(30 * MIN);
    const said = (now: ReturnType<typeof haEntityNow>) => {
      vi.mocked(haEntityNow).mockReturnValueOnce(now);
      return r.gone!("Garage door is unavailable", "sensor.garage");
    };
    expect(said("absent")).toBe("Garage door is no longer in Home Assistant");
    expect(said("reporting")).toBe("Garage door is available again");
    expect(said("unknown")).toBe("Garage door is no longer unavailable, but hasn't reported a value yet");
    expect(said(null)).toBe("Garage door is no longer listed as unavailable");
    expect(vi.mocked(haEntityNow)).toHaveBeenLastCalledWith("ha", "sensor.garage");
  });

  it("waits before a clear, longer just after Home Assistant has started", () => {
    const now = Date.now();
    expect(read("repair", snap({ runningSince: now - 60 * MIN }), ctx(undefined, now))!.goneAfterMs).toBe(5 * MIN);
    expect(read("repair", snap({ runningSince: now - 2 * MIN }), ctx(undefined, now))!.goneAfterMs).toBe(15 * MIN);
  });

  it("reads nothing while Home Assistant is held, or a part it couldn't read", () => {
    const held = snap({ held: "starting", carriedFrom: Date.now(), repairs: [repair("x/1", "X")], repairCounts: { red: 1, amber: 0 } });
    for (const c of ["repair", "notification", "integration", "unavailable"]) expect(read(c, held, ctx()), c).toBeNull();
    expect(read("repair", snap({ unread: ["repairs"] }), ctx())).toBeNull();
    expect(read("unavailable", snap({ unread: ["entities"] }), ctx())).toBeNull();
  });

  it("reads whether it runs normally: recovery and safe mode are problems, starting is neither", () => {
    expect(items(read("running", snap({ held: "recovery", recoveryMode: true }), ctx()))).toEqual({
      running: {
        bad: true,
        text: "Home Assistant is in recovery mode: its configuration didn't load, so nothing in the home runs or is watched",
        fact: { label: "Home Assistant", value: "Recovery mode" },
      },
    });
    expect(items(read("running", snap({ held: "safe", safeMode: true }), ctx())).running).toMatchObject({ bad: true, fact: { value: "Safe mode" } });
    expect(items(read("running", snap({ held: "starting" }), ctx())).running).toBe("hold");
    expect(items(read("running", snap(), ctx())).running).toMatchObject({ bad: false, text: "Home Assistant is running and read normally again" });
    expect(read("running", snap(), ctx({ running: 10 }))!.holdMs).toBe(10 * MIN);
  });
});

describe("evaluateHealth, for a condition that waits before it clears", () => {
  const reading = (items: [string, boolean][]): ConditionReading => ({
    items: new Map(items.map(([k, bad]) => [k, { bad, text: k }])),
    gone: (w) => `gone: ${w}`,
    goneAfterMs: 5 * MIN,
    atOnce: true,
  });
  it("keeps an item gone until it has stayed gone, and forgets the wait when it comes back", () => {
    const t0 = 1_000_000;
    let book = new Map<string, HealthState>();
    const step = (items: [string, boolean][], at: number) => {
      const out = evaluateHealth(book, [{ integration: "ha", condition: "repair", reading: reading(items) }], 3, at);
      book = out.next;
      return out.events.map((e) => `${e.type}: ${e.detail}`);
    };
    expect(step([["a", true]], t0)).toEqual(["warning: a"]);
    // Gone at a restart, raised again a minute later: nothing said.
    expect(step([], t0 + MIN)).toEqual([]);
    expect(step([["a", true]], t0 + 2 * MIN)).toEqual([]);
    // Gone for good: said once it has stayed gone five minutes.
    expect(step([], t0 + 3 * MIN)).toEqual([]);
    expect(step([], t0 + 7 * MIN)).toEqual([]);
    expect(step([], t0 + 8 * MIN)).toEqual(["cleared: gone: a"]);
  });

  // #651's review: gone at the last reading before a gap (it restarted,
  // or couldn't be read), and cleared at the first after it.
  it("counts the wait from when the service is back, after a gap without readings", () => {
    const t0 = 1_000_000;
    let book = new Map<string, HealthState>();
    const step = (items: [string, boolean][], at: number, goneFrom?: number) => {
      const out = evaluateHealth(book, [{ integration: "ha", condition: "repair", reading: { ...reading(items), goneFrom } }], 3, at);
      book = out.next;
      return out.events.map((e) => `${e.type}: ${e.detail}`);
    };
    expect(step([["a", true]], t0, t0 - 60 * MIN)).toEqual(["warning: a"]);
    expect(step([], t0 + MIN, t0 - 60 * MIN)).toEqual([]);
    // Twenty minutes without a reading; back, running again since now.
    const back = t0 + 21 * MIN;
    expect(step([], back, back)).toEqual([]);
    expect(step([], back + 4 * MIN, back)).toEqual([]);
    expect(step([], back + 5 * MIN, back)).toEqual(["cleared: gone: a"]);
  });
});

describe("mergeEvents, for Home Assistant's repairs", () => {
  // #651's second try-out: 25 repairs arrived as "5 titles and 20 more",
  // the critical ones among the 20.
  it("names the worst first", () => {
    const events = Array.from({ length: 25 }, (_, i) => ({
      key: `ha|repair|${i}`,
      integration: "ha",
      condition: "repair",
      type: "warning" as const,
      detail: i < 20 ? `Repair (warning): W${i}` : `Repair (critical): C${i}`,
      facts: [{ label: "X", value: i < 20 ? "Warning" : "Critical" }],
      rank: i < 20 ? 2 : 0,
    }));
    const [merged] = mergeEvents(events);
    expect(merged.detail).toBe("Repair (critical): C20; Repair (critical): C21; Repair (critical): C22; Repair (critical): C23; Repair (critical): C24; and 20 more");
    expect(merged.facts![0]).toEqual({ label: "X", value: "Critical" });
  });
});

describe("Home Assistant's alerts, sent", () => {
  let dir: string;
  const config = (alertOn: string[], alertAfter?: Record<string, number>) =>
    configSchema.parse({
      settings: { alerts: { enabled: true, confirmations: 2, channels: [{ id: "c", type: "webhook", url: "https://hook" }] } },
      integrations: [{ id: "ha", type: "homeassistant", url: "http://ha.lan:8123", apiKey: "k", alertOn, ...(alertAfter ? { alertAfter } : {}) }],
    });
  const at = (data: HomeAssistantSnapshot | null, t: number, error: string | null = null): MonitorEntry =>
    ({ id: "ha", type: "homeassistant", label: "Home", configured: true, enabled: true, urlSet: true, actionsAllowed: false, data, error, at: t }) as MonitorEntry;
  const sent = async () => {
    const { dispatchAlerts } = await import("./alerts");
    const all = vi.mocked(dispatchAlerts).mock.calls.flatMap((c) => c[1]);
    vi.mocked(dispatchAlerts).mockClear();
    return all.map((a) => `${a.event.type}: ${a.event.detail}`);
  };

  beforeEach(async () => {
    resetAlertState();
    resetCountedSnapshots();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "ctrl-ha-alerts-"));
    vi.stubEnv("CONFIG_PATH", path.join(dir, "config.yaml"));
    vi.mocked(haListed).mockReturnValue(null);
    vi.mocked(haEntityNow).mockReturnValue(null);
    await sent();
  });
  afterEach(async () => {
    await alertStateSaved();
    vi.unstubAllEnvs();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("sends the repairs and notifications already there at once, and clears each once it has stayed gone", async () => {
    const cfg = config(["repair", "notification"]);
    const there = snap({
      repairs: [repair("automation/blinds", "Automation Morning blinds failed to set up")],
      repairCounts: { red: 1, amber: 0 },
      notifications: [notice("leak", "Water leak in the laundry room")],
      notificationCount: 1,
    });
    const t0 = Date.now();
    // At the first reading, though the channels ask for two in a row, and
    // a repair and a notification each in a message of its own kind.
    await checkIntegrationAlerts(cfg, [at(there, 1)], t0);
    expect(await sent()).toEqual(["warning: Repair (error): Automation Morning blinds failed to set up", "warning: Notification: Water leak in the laundry room"]);
    await checkIntegrationAlerts(cfg, [at(snap(), 2)], t0 + MIN);
    expect(await sent()).toEqual([]);
    await checkIntegrationAlerts(cfg, [at(snap(), 3)], t0 + 7 * MIN);
    expect(await sent()).toEqual([
      "cleared: no longer on Home Assistant's Repairs page: Automation Morning blinds failed to set up",
      "cleared: no longer shown in Home Assistant (dismissed, or Home Assistant restarted): Water leak in the laundry room",
    ]);
  });

  // #651's second try-out: a repair an integration raises again as it sets
  // up after a restart cleared at the first reading, and came back a minute
  // later, every restart.
  it("doesn't clear and send again a repair raised again after a restart", async () => {
    const cfg = config(["repair"]);
    const there = (runningSince?: number) => snap({ repairs: [repair("z/1", "Z-Wave needs updating", "critical")], repairCounts: { red: 1, amber: 0 }, runningSince });
    const t0 = Date.now();
    await checkIntegrationAlerts(cfg, [at(there(t0 - 60 * MIN), 1)], t0);
    expect(await sent()).toEqual(["warning: Repair (critical): Z-Wave needs updating"]);
    const restarted = t0 + 10 * MIN;
    await checkIntegrationAlerts(cfg, [at(snap({ held: "starting" }), 2)], restarted - MIN);
    await checkIntegrationAlerts(cfg, [at(snap({ runningSince: restarted }), 3)], restarted);
    await checkIntegrationAlerts(cfg, [at(snap({ runningSince: restarted }), 4)], restarted + 6 * MIN);
    await checkIntegrationAlerts(cfg, [at(there(restarted), 5)], restarted + 7 * MIN);
    expect(await sent()).toEqual([]);
  });

  // #651's review: gone at the reading before Home Assistant couldn't be
  // read for a while, a repair cleared at the first reading after, though
  // it hadn't yet had the time to be raised again.
  it("doesn't clear a repair at the first reading after a gap", async () => {
    const cfg = config(["repair"]);
    const t0 = Date.now();
    const there = snap({ repairs: [repair("z/1", "Z-Wave needs updating", "critical")], repairCounts: { red: 1, amber: 0 }, runningSince: t0 - 60 * MIN });
    await checkIntegrationAlerts(cfg, [at(there, 1)], t0);
    expect(await sent()).toEqual(["warning: Repair (critical): Z-Wave needs updating"]);
    await checkIntegrationAlerts(cfg, [at(snap({ runningSince: t0 - 60 * MIN }), 2)], t0 + MIN);
    for (let i = 0; i < 20; i++) await checkIntegrationAlerts(cfg, [at(null, 3 + i, "Connection refused")], t0 + (2 + i) * MIN);
    // Back: running as itself again since this reading, which the client
    // says (its run starts afresh after a reading that failed).
    const back = t0 + 25 * MIN;
    await checkIntegrationAlerts(cfg, [at(snap({ runningSince: back }), 30)], back);
    await checkIntegrationAlerts(cfg, [at(snap({ runningSince: back }), 31)], back + 10 * MIN);
    expect(await sent()).toEqual([]);
    await checkIntegrationAlerts(cfg, [at(snap({ runningSince: back }), 32)], back + 15 * MIN);
    expect(await sent()).toEqual(["cleared: no longer on Home Assistant's Repairs page: Z-Wave needs updating"]);
  });

  // #651's review: any reading that failed started Home Assistant's run
  // afresh, and with it the longer wait after a start, so a home whose
  // states read timed out every few minutes never sent its clears.
  it("clears all the same when a reading fails every few minutes", async () => {
    forgetHaReadings();
    let fail = false;
    let raised: string[] = [];
    const issue = (id: string) => ({ domain: "zwave_js", issue_id: id, translation_key: id, severity: "error", created: "2026-12-16T10:00:00+00:00" });
    const server = http.createServer((req, res) => {
      res.writeHead(fail ? 504 : 200, { "content-type": "application/json" });
      if (fail) return res.end(JSON.stringify({ message: "504: Gateway Timeout" }));
      if (req.url === "/api/config") return res.end(JSON.stringify({ version: "2026.12.2", location_name: "Home", state: "RUNNING" }));
      res.end(JSON.stringify([{ entity_id: "light.kitchen", state: "on", attributes: {}, last_changed: "2026-12-16T10:00:00+00:00" }]));
    });
    server.on("upgrade", (req, socket) => {
      const ws = acceptWebSocket(req, socket, (text: string, ws: { send: (t: string) => void }) => {
        const m = JSON.parse(text);
        if (m.type === "auth") return ws.send(JSON.stringify({ type: "auth_ok", ha_version: "2026.12.2" }));
        const result = m.type === "repairs/list_issues" ? { issues: raised.map(issue) } : m.type === "frontend/get_translations" ? { resources: {} } : [];
        ws.send(JSON.stringify({ id: m.id, type: "result", success: true, result }));
      });
      ws?.send(JSON.stringify({ type: "auth_required", ha_version: "2026.12.2" }));
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const cfg = config(["repair"]);
    const t0 = Date.now();
    const said: string[] = [];
    // A reading a minute, every fourth failing: a repair there at the
    // first, gone from the next; another raised at the seventeenth, gone
    // from the next (which fails).
    for (let i = 0; i <= 30; i++) {
      const now = t0 + i * MIN;
      fail = i % 4 === 2;
      raised = i === 0 ? ["first"] : i === 17 ? ["second"] : [];
      const entry = await getHomeAssistantSnapshot({ url, apiKey: "k", id: "ha" }, { now }).then(
        (d) => at(d, i + 1),
        (e: Error) => at(null, i + 1, e.message)
      );
      await checkIntegrationAlerts(cfg, [entry], now);
      said.push(...(await sent()).map((x) => `${i}: ${x}`));
    }
    await new Promise<void>((r) => server.close(() => r()));
    // The first clears once it has stayed gone the longer wait after Home
    // Assistant was first read running, 14 minutes after it went; the
    // second five minutes after it was first read gone. The failed
    // readings in between are no restart.
    expect(said).toEqual([
      "0: warning: Repair (error): Zwave js: first",
      "15: cleared: no longer on Home Assistant's Repairs page: Zwave js: first",
      "17: warning: Repair (error): Zwave js: second",
      "24: cleared: no longer on Home Assistant's Repairs page: Zwave js: second",
    ]);
  });

  // #651's second try-out: recovery mode, safe mode and a refused token
  // sent nothing, though nothing in the home was watched.
  it("says when Home Assistant isn't running normally, or turns the token down, once it has lasted", async () => {
    const cfg = config(["running"], { running: 5 });
    const t0 = Date.now();
    const recovery = snap({ held: "recovery", recoveryMode: true });
    for (let i = 0; i < 5; i++) await checkIntegrationAlerts(cfg, [at(recovery, i + 1)], t0 + i * MIN);
    expect(await sent()).toEqual([]);
    await checkIntegrationAlerts(cfg, [at(recovery, 6)], t0 + 5 * MIN);
    expect(await sent()).toEqual(["warning: Home Assistant is in recovery mode: its configuration didn't load, so nothing in the home runs or is watched"]);
    await checkIntegrationAlerts(cfg, [at(snap(), 7)], t0 + 6 * MIN);
    expect(await sent()).toEqual(["cleared: Home Assistant is running and read normally again"]);
    // A refused token: no snapshot comes of it, and it's said all the same.
    const refused = "Invalid token: make a long-lived access token in Home Assistant, on your profile's Security tab";
    for (let i = 0; i < 6; i++) await checkIntegrationAlerts(cfg, [at(null, 10 + i, refused)], t0 + (10 + i) * MIN);
    expect(await sent()).toEqual([
      "warning: Home Assistant turned CtrlCenter's token down, so nothing in the home is watched: make a new long-lived token in Home Assistant, on your profile's Security tab, and save it in CtrlCenter",
    ]);
    // Out of reach is for its app's uptime check: nothing, either way.
    for (let i = 0; i < 6; i++) await checkIntegrationAlerts(cfg, [at(null, 20 + i, "Connection refused")], t0 + (20 + i) * MIN);
    expect(await sent()).toEqual([]);
  });

  it("holds every alert while Home Assistant starts, stops or recovers, and clears nothing", async () => {
    const cfg = config(["repair", "notification", "integration", "unavailable"], { integration: 1, unavailable: 5 });
    const why = "Home Assistant is starting";
    const there = snap({
      repairs: [repair("automation/blinds", "Automation Morning blinds failed to set up")],
      repairCounts: { red: 1, amber: 0 },
      notifications: [notice("leak", "Water leak in the laundry room")],
      notificationCount: 1,
      integrations: { total: 10, failed: 1, retrying: 0, unloadFailed: 0, troubled: [entry("e1", "AdGuard Home", "", "failed")] },
      unavailable: [gone("sensor.garage", "Garage door")],
      entities: { total: 100, unavailable: 1, unknown: 0 },
    });
    const held = snap({ held: "starting", unread: ["repairs", "notifications", "integrations", "entities"], unreadWhy: { repairs: why, notifications: why, integrations: why, entities: why } });
    const t0 = Date.now();
    for (let i = 0; i < 6; i++) await checkIntegrationAlerts(cfg, [at(there, i + 1)], t0 + i * MIN);
    expect((await sent()).length).toBeGreaterThan(0);
    for (let i = 0; i < 10; i++) await checkIntegrationAlerts(cfg, [at(held, 10 + i)], t0 + (10 + i) * MIN);
    // Carried over from its last reading, starting, it's no reading either.
    for (let i = 0; i < 10; i++) await checkIntegrationAlerts(cfg, [at({ ...there, held: "starting", carriedFrom: t0 }, 30 + i)], t0 + (30 + i) * MIN);
    expect(await sent()).toEqual([]);
  });

  it("sends an entity that was already unavailable once the time set has passed from the switch going on", async () => {
    const cfg = config(["unavailable"], { unavailable: 10 });
    const out = snap({ unavailable: [gone("sensor.garage", "Garage door")], entities: { total: 100, unavailable: 1, unknown: 0 } });
    const t0 = Date.now();
    await checkIntegrationAlerts(cfg, [at(out, 1)], t0);
    await checkIntegrationAlerts(cfg, [at(out, 2)], t0 + MIN);
    expect(await sent()).toEqual([]);
    await checkIntegrationAlerts(cfg, [at(out, 3)], t0 + 10 * MIN);
    expect(await sent()).toEqual(["warning: Garage door is unavailable"]);
    vi.mocked(haEntityNow).mockReturnValue("reporting");
    await checkIntegrationAlerts(cfg, [at(snap(), 4)], t0 + 11 * MIN);
    await checkIntegrationAlerts(cfg, [at(snap(), 5)], t0 + 17 * MIN);
    expect(await sent()).toEqual(["cleared: Garage door is available again"]);
  });
});
