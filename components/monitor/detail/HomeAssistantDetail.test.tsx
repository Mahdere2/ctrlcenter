import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { HomeAssistantSnapshot } from "@/lib/services/homeassistant";
import { MonitorIntegrationContext } from "../actions";
import HomeAssistantDetail from "./HomeAssistantDetail";

// Home Assistant's page (#651): what needs a look, then the entities, the
// updates and the batteries. Every list says what it is when it's empty,
// and what it couldn't read.

const data = (over: Partial<HomeAssistantSnapshot> = {}): HomeAssistantSnapshot => ({
  version: "2026.12.2",
  location: "Maple Street",
  state: "RUNNING",
  recoveryMode: false,
  safeMode: false,
  entities: { total: 155, unavailable: 2, unknown: 1 },
  domains: [
    { domain: "sensor", count: 90 },
    { domain: "light", count: 18 },
    { domain: "automation", count: 12 },
    { domain: "switch", count: 6 },
    { domain: "binary_sensor", count: 12 },
    { domain: "update", count: 5 },
    { domain: "person", count: 2 },
  ],
  unavailable: [
    { id: "binary_sensor.garage_door_tilt", name: "Garage door tilt sensor", state: "unavailable", since: null },
    { id: "media_player.living_room_tv", name: "Living room TV", state: "unavailable", since: null },
  ],
  unknown: [{ id: "sensor.washer_remaining", name: "Washing machine program remaining", state: "unknown", since: null }],
  automations: { total: 12, on: 9, unavailable: 1 },
  updates: [{ id: "update.core", name: "Home Assistant Core Update", installed: "2026.12.2", latest: "2026.12.3", installing: false }],
  updateCount: 1,
  batteries: [
    { id: "binary_sensor.gate_battery", name: "Garden gate sensor battery", level: null },
    { id: "sensor.motion_battery", name: "Hallway motion sensor battery", level: 8 },
    { id: "sensor.lock_battery", name: "Front door lock battery", level: 14 },
  ],
  lowBatteries: 3,
  repairs: [
    { id: "automation/x", domain: "automation", integration: "Automation", severity: "error", title: "Automation Morning blinds failed to set up", at: null, breaksIn: null },
    { id: "homeassistant/y", domain: "homeassistant", integration: "Home Assistant", severity: "warning", title: "The country has not been configured", at: null, breaksIn: "2027.1.0" },
  ],
  repairCounts: { red: 1, amber: 1 },
  notifications: [{ id: "leak", title: "Water leak in the laundry room", message: "Check under the washing machine.", at: null }],
  notificationCount: 1,
  integrations: { total: 16, failed: 0, retrying: 1, unloadFailed: 0, troubled: [{ id: "s", domain: "sonos", name: "Sonos: Living room", state: "retrying", reason: "Unable to connect to 192.168.1.40" }] },
  ...over,
});

const mount = (d: HomeAssistantSnapshot) =>
  render(
    <MonitorIntegrationContext.Provider value="ha">
      <HomeAssistantDetail data={d} />
    </MonitorIntegrationContext.Provider>
  );
const section = (name: string) => screen.getByRole("region", { name });

describe("HomeAssistantDetail (#651)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("says what needs fixing first, then what's waiting", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    mount(data());
    // The top tile names the repair that needs fixing, not "Running" alone.
    expect(screen.getByText("Automation Morning blinds failed to set up", { selector: "span" })).toBeTruthy();
    const repairs = within(section("Repairs"));
    expect(repairs.getByText("Error")).toBeTruthy();
    expect(repairs.getByText("Home Assistant · breaks in 2027.1.0")).toBeTruthy();
    expect(within(section("Notifications")).getByText("Check under the washing machine.")).toBeTruthy();
    const integrations = within(section("Integrations"));
    expect(integrations.getByText("Sonos: Living room")).toBeTruthy();
    expect(integrations.getByText("Retrying")).toBeTruthy();
    expect(integrations.getByText("Unable to connect to 192.168.1.40")).toBeTruthy();
  });

  it("lists the entities not reporting, the updates and the low batteries", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    mount(data());
    const quiet = within(section("Unavailable or unknown"));
    expect(quiet.getAllByRole("listitem").map((li) => li.querySelector("p")?.textContent)).toEqual(["Garage door tilt sensor", "Living room TV", "Washing machine program remaining"]);
    expect(within(section("Updates")).getByText("2026.12.2 installed · 2026.12.3 available")).toBeTruthy();
    const batteries = within(section("Low batteries"));
    expect(batteries.getByText("8%")).toBeTruthy();
    expect(batteries.getByText("Low")).toBeTruthy();
    expect(screen.getByText("9", { selector: "span" }).parentElement?.textContent).toContain("of 12");
  });

  it("shows a long list a screenful at a time", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `sensor.s${i}`, name: `Sensor ${i}`, state: "unavailable" as const, since: null }));
    mount(data({ unavailable: many, unknown: [], entities: { total: 155, unavailable: 140, unknown: 0 } }));
    const quiet = within(section("Unavailable or unknown"));
    expect(quiet.getAllByRole("listitem")).toHaveLength(12);
    await userEvent.setup().click(quiet.getByRole("button", { name: "Show all 30" }));
    expect(quiet.getAllByRole("listitem")).toHaveLength(30);
    expect(quiet.getByText("The first 30 of 140: the rest are in Home Assistant.")).toBeTruthy();
  });

  it("lists an integration that couldn't be unloaded as still running, not failed", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    mount(data({ integrations: { total: 16, failed: 0, retrying: 0, unloadFailed: 1, troubled: [{ id: "u", domain: "sun", name: "Sun", state: "unloadFailed", reason: "" }] } }));
    const integrations = within(section("Integrations"));
    expect(integrations.getByText("Couldn't unload")).toBeTruthy();
    expect(integrations.getByText("Still running: restart Home Assistant to reload it")).toBeTruthy();
    expect(integrations.queryByText("Failed")).toBeNull();
  });

  it("says when there's nothing, and what it couldn't read, without calling it none", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    mount(
      data({
        repairs: [],
        repairCounts: { red: 0, amber: 0 },
        notifications: [],
        notificationCount: 0,
        integrations: { total: 0, failed: 0, retrying: 0, unloadFailed: 0, troubled: [] },
        unread: ["repairs", "notifications", "integrations"],
        unreadWhy: { repairs: "Its WebSocket API didn't answer", notifications: "Its WebSocket API didn't answer", integrations: "Its WebSocket API didn't answer" },
        unavailable: [],
        unknown: [],
        entities: { total: 155, unavailable: 0, unknown: 0 },
        updates: [],
        updateCount: 0,
        batteries: [],
        lowBatteries: 0,
      })
    );
    expect(within(section("Repairs")).getByText("Its WebSocket API didn't answer.")).toBeTruthy();
    expect(within(section("Repairs")).queryByText("No repairs.")).toBeNull();
    expect(screen.getAllByText("Couldn't be read")).toHaveLength(2);
    // The top tile says it, worth a look, as the deck does.
    expect(screen.getByText("Repairs and more unread").className).toContain("text-status-warning");
    expect(within(section("Unavailable or unknown")).getByText("Every entity is reporting.")).toBeTruthy();
    expect(within(section("Updates")).getByText("No updates waiting.")).toBeTruthy();
    expect(within(section("Low batteries")).getByText("No battery is low.")).toBeTruthy();
  });
});
