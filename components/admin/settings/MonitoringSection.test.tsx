import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { alertChannelSchema, alertsSchema, settingsSchema, type Settings } from "@/lib/schema";
import MonitoringSection from "./MonitoringSection";
import type { SettingsDraft } from "./useSettingsDraft";

// Members' notifications on the Alerts page (#635): the switch, and the
// email channel their email goes through.
const email = (id: string, name: string, host = "smtp.example.com", from = "home@example.com") =>
  alertChannelSchema.parse({ id, type: "email", name, smtp: { host, from, to: "admin@example.com" } });

function mount(alerts: Partial<Settings["alerts"]>, more: Partial<Settings> = {}) {
  const updateAlerts = vi.fn();
  const settings = { ...settingsSchema.parse({}), ...more };
  const full = { ...alertsSchema.parse({}), ...alerts };
  const d = { settings: { ...settings, alerts: full }, setSettings: vi.fn(), alerts: full, updateAlerts } as unknown as SettingsDraft;
  render(<MonitoringSection d={d} only="alerts" />);
  return updateAlerts;
}

// #1144: the hint gave an example's sum, not the one for the settings there.
describe("Confirmations before down", () => {
  const hint = () => {
    const field = screen.getByRole("spinbutton", { name: "Confirmations before down" });
    return document.getElementById(field.getAttribute("aria-describedby")!)!.textContent;
  };

  it("says how long an app can be down before an alert, as set", () => {
    mount({ enabled: true, confirmations: 3 }, { statusChecks: true, statusInterval: 5 });
    expect(hint()).toContain("As set, an app checked every 5 minutes can be down for 10 to 15 minutes before an alert goes out.");
  });

  it("says no time while the status checks are off", () => {
    mount({ enabled: true }, { statusChecks: false });
    expect(hint()).toMatch(/^How many whole checks in a row must fail first/);
    expect(hint()).not.toContain("As set");
  });
});

describe("Members' notifications by email (#635)", () => {
  it("has no email choice while members' notifications are off", () => {
    mount({ channels: [email("mail", "Mail")] });
    expect(screen.queryByLabelText(/Their email goes through/)).toBeNull();
  });

  it("offers each email channel, and none by default", async () => {
    const user = userEvent.setup();
    const updateAlerts = mount({
      members: { enabled: true, emailChannel: "" },
      channels: [email("mail", "Mail"), alertChannelSchema.parse({ id: "hook", type: "webhook", name: "Hook" })],
    });
    const select = screen.getByLabelText(/Their email goes through/) as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(["No email", "Mail"]);
    expect(select.value).toBe("");
    await user.selectOptions(select, "mail");
    expect(updateAlerts).toHaveBeenLastCalledWith({ members: { enabled: true, emailChannel: "mail" } });
  });

  it("says when the picked channel can't send yet, or is gone", () => {
    mount({ members: { enabled: true, emailChannel: "mail" }, channels: [email("mail", "Mail", "")] });
    expect(screen.getByText(/needs its server and From/)).toBeTruthy();
  });

  it("keeps a removed channel's choice visible, to change it", () => {
    mount({ members: { enabled: true, emailChannel: "old" }, channels: [] });
    const select = screen.getByLabelText(/Their email goes through/) as HTMLSelectElement;
    expect(select.value).toBe("old");
    expect(screen.getByText(/That channel is gone/)).toBeTruthy();
  });
});
