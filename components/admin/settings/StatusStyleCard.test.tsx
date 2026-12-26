import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { settingsSchema } from "@/lib/schema";
import StatusStyleCard from "./StatusStyleCard";
import type { SettingsDraft } from "./useSettingsDraft";

vi.mock("@/components/PrefsProvider", async (original) => ({
  ...(await original<typeof import("@/components/PrefsProvider")>()),
  useLookPrefs: () => ({ surfaceIsLight: false }),
}));

// #833: the boards and the Status page are set apart, each with a preview.
function show(settings: object = {}) {
  const setSettings = vi.fn();
  render(<StatusStyleCard d={{ settings: settingsSchema.parse({ statusChecks: true, ...settings }), setSettings } as unknown as SettingsDraft} />);
  return setSettings;
}
const group = (name: string) => within(screen.getByRole("group", { name }));
const saved = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls[0][0].statusStyle;

describe("the App status card", () => {
  it("offers the boards every style, and the page the ones that suit a row", () => {
    show();
    expect(group("Status on the boards").getAllByRole("button").map((b) => b.textContent)).toEqual(["Dot", "Border", "Ring", "Pill", "Bar", "Glow"]);
    expect(group("Status on the Status page").getAllByRole("button").map((b) => b.textContent)).toEqual(["Dot", "Pill", "Bar"]);
  });

  it("changes one and leaves the other", () => {
    const boards = show({ statusStyle: { page: "bar" } });
    fireEvent.click(group("Status on the boards").getByRole("button", { name: "Border" }));
    expect(saved(boards)).toEqual({ boards: "border", page: "bar" });
  });

  it("shows the choice on an app in each state", () => {
    show({ statusStyle: { boards: "border", page: "pill" } });
    expect(document.querySelectorAll(".state-border")).toHaveLength(4);
    expect(screen.getAllByText("Up")).toHaveLength(1);
    expect(screen.getAllByText("Down")).toHaveLength(2);
  });

  it("says where to turn checks on while there's nothing to show", () => {
    show({ statusChecks: false });
    expect(screen.getByRole("link", { name: "Monitors" }).getAttribute("href")).toBe("/admin/checks");
  });
});
