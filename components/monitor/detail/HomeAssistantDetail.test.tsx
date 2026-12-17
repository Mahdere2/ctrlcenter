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
    { domain: "sensor", name: "", count: 90 },
    { domain: "light", name: "", count: 18 },
    { domain: "automation", name: "", count: 12 },
    { domain: "switch", name: "", count: 6 },
    { domain: "binary_sensor", name: "", count: 12 },
    { domain: "update", name: "", count: 5 },
    { domain: "person", name: "", count: 2 },
  ],
  unavailable: [
    { id: "binary_sensor.garage_door_tilt", name: "Garage door tilt sensor", state: "unavailable", since: null },
    { id: "media_player.living_room_tv", name: "Living room TV", state: "unavailable", since: null },
  ],
  unknown: [{ id: "sensor.washer_remaining", name: "Washing machine program remaining", state: "unknown", since: null }],
  automations: { total: 12, on: 9, unavailable: 1 },
  automationsOff: [],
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
  integrations: { total: 16, failed: 0, retrying: 1, unloadFailed: 0, troubled: [{ id: "s", domain: "sonos", integration: "Sonos", entry: "", name: "Sonos: Living room", state: "retrying", reason: "Unable to connect to 192.168.1.40" }] },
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
    // The top tile says a repair needs fixing, not "Running" alone, in words
    // that fit it: its title is under Repairs, whole.
    expect(screen.getByText("A repair needs fixing", { selector: "span" }).className).toContain("text-status-down");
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
    expect(quiet.getAllByRole("listitem")).toHaveLength(10);
    await userEvent.setup().click(quiet.getByRole("button", { name: "Show all 30" }));
    expect(quiet.getAllByRole("listitem")).toHaveLength(30);
    expect(quiet.getByText("30 of 140 shown here. Home Assistant has the other 110.")).toBeTruthy();
  });

  it("lists an integration that couldn't be unloaded as still running, not failed", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    mount(data({ integrations: { total: 16, failed: 0, retrying: 0, unloadFailed: 1, troubled: [{ id: "u", domain: "sun", integration: "Sun", entry: "", name: "Sun", state: "unloadFailed", reason: "" }] } }));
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
  // #651's try-out, against a real Home Assistant.
  it("says recovery mode truthfully, and nothing it can't know", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    const why = "Home Assistant is in recovery mode: its configuration didn't load, so its integrations and entities aren't running";
    mount(
      data({
        held: "recovery",
        recoveryMode: true,
        unread: ["repairs", "notifications", "integrations", "entities"],
        unreadWhy: { repairs: why, notifications: why, integrations: why, entities: why },
        integrations: { total: 0, failed: 0, retrying: 0, unloadFailed: 0, troubled: [] },
      })
    );
    expect(screen.getByText("Recovery mode")).toBeTruthy();
    // Its subline doesn't say it again (#651's second try-out).
    expect(screen.getByText("Its configuration didn't load")).toBeTruthy();
    expect(within(section("Problems")).getByText("Home Assistant is in recovery mode: its configuration didn't load")).toBeTruthy();
    expect(within(section("Not read for now")).getByText(/its integrations and entities aren't running\. Its repairs, notifications, integrations and entities, and their alerts, wait until it's running normally again\./)).toBeTruthy();
    // Nothing said of what it can't know.
    for (const words of [/set up\./, "None yet", "None waiting", "All available"]) expect(screen.queryByText(words)).toBeNull();
  });

  it("names the automations off, every domain, and counts the integrations it lists", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    mount(
      data({
        automationsOff: [
          { id: "automation.morning_blinds", name: "Morning blinds", state: "unavailable", since: null },
          { id: "automation.away", name: "Away mode", state: "off", since: null },
        ],
        domains: Array.from({ length: 14 }, (_, i) => ({ domain: i === 0 ? "binary_sensor" : `domain${i}`, name: i === 1 ? "To-do list" : "", count: 20 - i })),
      })
    );
    const automations = within(section("Automations off"));
    expect(automations.getByText("Morning blinds")).toBeTruthy();
    expect(automations.getByText("Off")).toBeTruthy();
    // Every domain, a few at a time, with nothing hidden in an "Other".
    const domains = within(section("Entities by domain"));
    expect(domains.getByText("Binary sensor")).toBeTruthy();
    expect(domains.queryByText("Other")).toBeNull();
    await userEvent.setup().click(domains.getByRole("button", { name: "Show all 14" }));
    expect(domains.getAllByRole("listitem")).toHaveLength(14);
    // The badge counts what's listed, and says of how many.
    const integrations = section("Integrations");
    expect(within(integrations).getByText("1", { selector: "span" })).toBeTruthy();
    expect(within(integrations).getByText(/^1 of 16 integrations didn't set up/)).toBeTruthy();
  });

  it("keeps the Entities tile neutral, labels an update plainly, and breaks an id at its dots and underscores", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    const { container } = mount(data());
    const entities = screen.getByText("Entities", { selector: "span" }).parentElement!;
    expect(within(entities).getByText("155").className).toContain("text-ink-90");
    // No chip that looks like a button: an update is a row, and says so.
    expect(within(section("Updates")).queryByText("Update")).toBeNull();
    const id = within(section("Unavailable or unknown")).getByText((_, el) => el?.textContent === "binary_sensor.garage_door_tilt" && el.tagName === "SPAN");
    expect(id.querySelectorAll("wbr")).toHaveLength(4);
    expect(container.querySelectorAll("[class*=truncate]").length).toBeGreaterThan(0);
  });

  it("shows every notification on asking, each whole", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    const long = "A".repeat(600);
    const many = Array.from({ length: 14 }, (_, i) => ({ id: `n${i}`, title: `Notice ${i}`, message: i === 0 ? long : "", at: null }));
    mount(data({ notifications: many, notificationCount: 14 }));
    const notices = within(section("Notifications"));
    expect(notices.getAllByText(/^Notice \d+$/)).toHaveLength(10);
    expect(notices.getByText(long)).toBeTruthy();
    await userEvent.setup().click(notices.getByRole("button", { name: "Show all 14" }));
    expect(notices.getAllByText(/^Notice \d+$/)).toHaveLength(14);
  });
  // #651's second try-out.
  it("says what it shows isn't current: a restart's last reading, or a refresh that failed", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    const { rerender } = mount(data({ held: "starting", state: "NOT_RUNNING", carriedFrom: Date.now() - 120_000 }));
    expect(screen.getByText("Starting")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/^Home Assistant is starting: what follows is its last reading.*It's read again, and its alerts with it, once it's running\.$/);
    // Its last reading's lists stand, so the page isn't blank.
    expect(within(section("Repairs")).getByText("Error")).toBeTruthy();
    rerender(
      <MonitorIntegrationContext.Provider value="ha">
        <HomeAssistantDetail data={data()} stale />
      </MonitorIntegrationContext.Provider>
    );
    expect(screen.getByText("Not answering")).toBeTruthy();
    expect(screen.getByText("Showing its last reading")).toBeTruthy();
    expect(screen.queryByText("Running")).toBeNull();
  });

  it("titles its problems as what they are, and its domains by Home Assistant's names", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    mount(data({ domains: [{ domain: "todo", name: "To-do list", count: 3 }] }));
    expect(within(section("Problems")).getByText("Worth a look")).toBeTruthy();
    const domains = section("Entities by domain");
    expect(within(domains).getByText("To-do list")).toBeTruthy();
    expect(within(domains).getByText("155 entities in 1 domain, the largest first.")).toBeTruthy();
  });
});
