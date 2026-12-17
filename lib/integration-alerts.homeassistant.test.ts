import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { configSchema } from "./schema";
import type { MonitorEntry } from "./monitor";
import type { HaEntity, HaEntry, HaNotification, HaRepair, HomeAssistantSnapshot } from "./services/homeassistant";
import { alertStateSaved, resetAlertState } from "./alert-state";
import { CONDITION_READERS, checkIntegrationAlerts, resetCountedSnapshots, type ConditionReading, type ReaderContext } from "./integration-alerts";

// Home Assistant's alerts (#651): a repair, a notification, an integration
// that can't set up, an entity that stays unavailable. Each is sent for
// what's already there when its switch goes on, as Unraid's are.
vi.mock("./log", () => ({ log: { warn: vi.fn(), info: vi.fn() }, errorReason: (e: unknown) => String(e) }));
vi.mock("./alerts", async (original) => ({
  ...(await original<typeof import("./alerts")>()),
  dispatchAlerts: vi.fn(async () => {}),
}));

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
const entry = (id: string, name: string, state: HaEntry["state"]): HaEntry => ({ id, domain: "x", integration: name, name, state, reason: "" });

describe("Home Assistant's conditions", () => {
  const read = (condition: string, s: HomeAssistantSnapshot, ctx?: ReaderContext) =>
    (CONDITION_READERS.homeassistant as Record<string, (d: HomeAssistantSnapshot, ctx?: ReaderContext) => ConditionReading | null>)[condition](s, ctx);
  const items = (r: ConditionReading | null) => Object.fromEntries(r?.items ?? []);
  const ctx = (alertAfter?: Record<string, number>): ReaderContext => ({ integration: { type: "homeassistant", alertAfter }, known: () => false });

  it("reads each repair and notification by its id, and nothing of a part it couldn't read", () => {
    const s = snap({
      repairs: [repair("automation/blinds", "Automation Morning blinds failed to set up")],
      repairCounts: { red: 1, amber: 0 },
      notifications: [notice("leak", "Water leak", "Check under the washer.")],
      notificationCount: 1,
    });
    // Each with a report's row that says more than its title, as Unraid's
    // disks' and TrueNAS's pools' do: whose and how severe, or its message.
    expect(items(read("repair", s))).toEqual({
      "automation/blinds": { bad: true, text: "Automation Morning blinds failed to set up", fact: { label: "X", value: "Error" } },
    });
    expect(read("repair", s)!.gone!("Automation Morning blinds failed to set up")).toBe(
      "no longer on Home Assistant's Repairs page (fixed, or ignored): Automation Morning blinds failed to set up"
    );
    // Its message in its text too, which is all a channel without the
    // report's rows sends (#651's review), cut to fit a title there.
    expect(items(read("notification", s))).toEqual({
      leak: { bad: true, text: "Water leak: Check under the washer.", fact: { label: "Water leak", value: "Check under the washer." } },
    });
    const long = read("notification", snap({ notifications: [notice("leak", "Leak sensor", `Water detected under the kitchen sink. ${"Check it. ".repeat(40)}`)], notificationCount: 1 }))!;
    const said = (long.items.get("leak") as { text: string; fact: { value: string } });
    expect(said.text).toMatch(/^Leak sensor: Water detected under the kitchen sink\. .*…$/);
    expect(said.text.length).toBeLessThanOrEqual("Leak sensor: ".length + 160);
    expect(said.fact.value.length).toBeGreaterThan(300);
    // A restart drops every notification: gone isn't said to be dismissed.
    expect(read("notification", s)!.gone!("Water leak")).toBe("no longer shown in Home Assistant (dismissed, or Home Assistant restarted): Water leak");
    // Events, each sent at the first reading that sees it.
    expect([read("repair", s)!.atOnce, read("notification", s)!.atOnce]).toEqual([true, true]);
    expect(read("unavailable", s, ctx())!.atOnce).toBeUndefined();
    expect(read("repair", snap({ unread: ["repairs"] }))).toBeNull();
    expect(read("notification", snap({ unread: ["notifications"] }))).toBeNull();
    expect(read("integration", snap({ unread: ["integrations"] }), ctx())).toBeNull();
  });

  it("reads an integration that can't set up, and an entity unavailable, once each has lasted the time set", () => {
    const s = snap({
      integrations: { total: 10, failed: 1, retrying: 0, unloadFailed: 0, troubled: [entry("e1", "Philips Hue", "failed")] },
      unavailable: [gone("sensor.garage", "Garage door")],
      entities: { total: 100, unavailable: 1, unknown: 0 },
    });
    expect(read("integration", s, ctx())).toMatchObject({ holdMs: 15 * 60_000 });
    expect(read("integration", s, ctx({ integration: 5 }))).toMatchObject({ holdMs: 5 * 60_000 });
    expect(items(read("integration", s, ctx()))).toEqual({ e1: { bad: true, text: "Philips Hue failed to set up", fact: { label: "Philips Hue", value: "Failed to set up" } } });
    const r = read("unavailable", s, ctx())!;
    expect(r.holdMs).toBe(30 * 60_000);
    expect(items(r)).toEqual({ "sensor.garage": { bad: true, text: "Garage door is unavailable", fact: { label: "Garage door", value: "Unavailable" } } });
    expect(r.gone!("Garage door is unavailable")).toBe("Garage door is no longer unavailable");
  });

  it("says nothing of an integration that couldn't be unloaded: it's still running", () => {
    const s = snap({ integrations: { total: 10, failed: 0, retrying: 0, unloadFailed: 1, troubled: [entry("e2", "Sun", "unloadFailed")] } });
    const r = read("integration", s, ctx())!;
    expect(items(r)).toEqual({});
    expect(r.unread).toBeUndefined();
  });

  it("doesn't take one crowded out of a capped list for one that's gone", () => {
    const capped = read("unavailable", snap({ unavailable: [gone("sensor.a", "A")], entities: { total: 300, unavailable: 150, unknown: 0 } }), ctx())!;
    expect(capped.unread?.("sensor.z")).toBe(true);
    const whole = read("unavailable", snap({ unavailable: [gone("sensor.a", "A")], entities: { total: 300, unavailable: 1, unknown: 0 } }), ctx())!;
    expect(whole.unread).toBeUndefined();
  });
});

describe("Home Assistant's alerts, sent", () => {
  let dir: string;
  const MIN = 60_000;
  const config = (alertOn: string[], alertAfter?: Record<string, number>) =>
    configSchema.parse({
      settings: { alerts: { enabled: true, confirmations: 2, channels: [{ id: "c", type: "webhook", url: "https://hook" }] } },
      integrations: [{ id: "ha", type: "homeassistant", url: "http://ha.lan:8123", apiKey: "k", alertOn, ...(alertAfter ? { alertAfter } : {}) }],
    });
  const at = (data: HomeAssistantSnapshot, t: number): MonitorEntry =>
    ({ id: "ha", type: "homeassistant", label: "Home Assistant", configured: true, enabled: true, urlSet: true, actionsAllowed: false, data, error: null, at: t }) as MonitorEntry;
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
    await sent();
  });
  afterEach(async () => {
    await alertStateSaved();
    vi.unstubAllEnvs();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("sends the repairs and notifications already there when the switch goes on, and says when each is over", async () => {
    const cfg = config(["repair", "notification"]);
    const there = snap({
      repairs: [repair("automation/blinds", "Automation Morning blinds failed to set up")],
      repairCounts: { red: 1, amber: 0 },
      notifications: [notice("leak", "Water leak in the laundry room")],
      notificationCount: 1,
    });
    // At the first reading, though the channels ask for two in a row.
    await checkIntegrationAlerts(cfg, [at(there, 1)]);
    expect(await sent()).toEqual(["warning: Automation Morning blinds failed to set up", "warning: Water leak in the laundry room"]);
    await checkIntegrationAlerts(cfg, [at(there, 2)]);
    expect(await sent()).toEqual([]);
    await checkIntegrationAlerts(cfg, [at(snap(), 3)]);
    expect(await sent()).toEqual([
      "cleared: no longer on Home Assistant's Repairs page (fixed, or ignored): Automation Morning blinds failed to set up",
      "cleared: no longer shown in Home Assistant (dismissed, or Home Assistant restarted): Water leak in the laundry room",
    ]);
  });

  // #651's try-out: in recovery mode, and while it started, the alerts sent
  // clears for an integration that "set up", entities "no longer
  // unavailable" and notifications "dismissed", none of which anyone did.
  it("holds every alert while Home Assistant starts, stops or recovers, and clears nothing", async () => {
    const cfg = config(["repair", "notification", "integration", "unavailable"], { integration: 1, unavailable: 5 });
    const why = "Home Assistant is starting";
    const there = snap({
      repairs: [repair("automation/blinds", "Automation Morning blinds failed to set up")],
      repairCounts: { red: 1, amber: 0 },
      notifications: [notice("leak", "Water leak in the laundry room")],
      notificationCount: 1,
      integrations: { total: 10, failed: 1, retrying: 0, unloadFailed: 0, troubled: [entry("e1", "AdGuard Home", "failed")] },
      unavailable: [gone("sensor.garage", "Garage door")],
      entities: { total: 100, unavailable: 1, unknown: 0 },
    });
    const held = snap({ held: "starting", unread: ["repairs", "notifications", "integrations", "entities"], unreadWhy: { repairs: why, notifications: why, integrations: why, entities: why } });
    const t0 = Date.now();
    for (let i = 0; i < 6; i++) await checkIntegrationAlerts(cfg, [at(there, i + 1)], t0 + i * MIN);
    expect((await sent()).length).toBeGreaterThan(0);
    for (let i = 0; i < 10; i++) await checkIntegrationAlerts(cfg, [at(held, 10 + i)], t0 + (10 + i) * MIN);
    expect(await sent()).toEqual([]);
  });

  it("sends an entity that was already unavailable once it has been for the time set", async () => {
    const cfg = config(["unavailable"], { unavailable: 10 });
    const out = snap({ unavailable: [gone("sensor.garage", "Garage door")], entities: { total: 100, unavailable: 1, unknown: 0 } });
    const t0 = Date.now();
    await checkIntegrationAlerts(cfg, [at(out, 1)], t0);
    await checkIntegrationAlerts(cfg, [at(out, 2)], t0 + MIN);
    expect(await sent()).toEqual([]);
    await checkIntegrationAlerts(cfg, [at(out, 3)], t0 + 10 * MIN);
    expect(await sent()).toEqual(["warning: Garage door is unavailable"]);
    await checkIntegrationAlerts(cfg, [at(snap(), 4)], t0 + 11 * MIN);
    expect(await sent()).toEqual(["cleared: Garage door is no longer unavailable"]);
  });
});
