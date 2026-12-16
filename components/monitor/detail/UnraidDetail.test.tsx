import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConfirmProvider } from "@/components/admin/Confirm";
import type { UnraidContainer, UnraidDetail as UnraidDetailData, UnraidDisk } from "@/lib/services/unraid";
import { MonitorIntegrationContext } from "../actions";
import UnraidDetail from "./UnraidDetail";

// Unraid's page (#1133): the array, the parity check, each disk with its
// trouble, the containers, the VMs and the unread notifications.

const TB = 1e12;
const disk = (name: string, label: string, kind: UnraidDisk["kind"], over: Partial<UnraidDisk> = {}): UnraidDisk => ({
  id: name,
  name,
  label,
  kind,
  device: "sdb",
  status: "DISK_OK",
  problem: null,
  errors: 0,
  temperature: 36,
  spunDown: false,
  ssd: false,
  size: 8 * TB,
  fsSize: kind === "parity" ? null : 8 * TB,
  fsUsed: kind === "parity" ? null : 6 * TB,
  fsFree: kind === "parity" ? null : 2 * TB,
  fsType: kind === "parity" ? "" : "xfs",
  ...over,
});
const box = (name: string, over: Partial<UnraidContainer> = {}): UnraidContainer => ({
  id: `server:${name}`,
  name,
  image: `example/${name}:latest`,
  state: "running",
  status: "Up 3 days",
  autoStart: true,
  updateAvailable: false,
  health: "ok",
  ...over,
});

const data = (over: Partial<UnraidDetailData> = {}): UnraidDetailData => ({
  array: { state: "STARTED", started: true, size: 16 * TB, used: 12 * TB, free: 4 * TB, usedRatio: 0.75 },
  disks: [
    disk("parity", "Parity", "parity"),
    disk("disk1", "Disk 1", "data", { temperature: 51 }),
    disk("disk2", "Disk 2", "data", { errors: 12 }),
    disk("disk3", "Disk 3", "data", { temperature: null, spunDown: true }),
    disk("cache", "Cache", "cache", { ssd: true, temperature: 44 }),
  ],
  parity: { status: "RUNNING", running: true, paused: false, operation: "check", progress: 63, errors: 0, startedAt: null, duration: null, speed: 187 },
  containers: [box("nextcloud", { updateAvailable: true }), box("minecraft", { state: "exited", status: "Exited (137) 2 days ago", health: "stopped", exitCode: 137 })],
  containerTotals: { running: 1, paused: 0, stopped: 1, unhealthy: 0, total: 2 },
  notifications: {
    unread: { alert: 1, warning: 1, info: 2, total: 4 },
    notices: [
      { id: "a", level: "alert", title: "Unraid Disk 2 error", message: "Disk 2 has read errors", description: "WDC_WD80 (sdc)", at: null },
      { id: "b", level: "warning", title: "Unraid Disk 1 temperature", message: "Disk 1 is hot (51 C)", description: "", at: null },
    ],
    complete: true,
  },
  vms: [
    { id: "v1", name: "Windows 11", state: "RUNNING", running: true },
    { id: "v2", name: "Ubuntu", state: "SHUTOFF", running: false },
  ],
  system: { hostname: "Tower", version: "7.2.2", bootedAt: null, cpu: "", cores: 10, threads: 16, cpuLoad: 12, memory: null, memoryUsed: null },
  ...over,
});

const mount = (d: UnraidDetailData, actionsAllowed = false) =>
  render(
    <MonitorIntegrationContext.Provider value="unraid">
      <ConfirmProvider>
        <UnraidDetail data={d} actionsAllowed={actionsAllowed} />
      </ConfirmProvider>
    </MonitorIntegrationContext.Provider>
  );
const rowOf = (name: string) => screen.getByText(name).closest("li")!;

const section = (name: string) => screen.getByRole("region", { name });

describe("UnraidDetail (#1133)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the array, the parity check under way, and the unread notifications", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    mount(data());
    expect(within(section("Array")).getByText("63% done · 187 MB/s")).toBeTruthy();
    const notices = within(section("Notifications"));
    expect(notices.getByText("Disk 2 has read errors: WDC_WD80 (sdc)")).toBeTruthy();
    expect(notices.getByText("Disk 1 is hot (51 C)")).toBeTruthy();
  });

  it("says when the alerts it counts are further back than it reads", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    mount(data({ notifications: { unread: { alert: 2, warning: 0, info: 1500, total: 1502 }, notices: [], complete: false } }));
    const notices = within(section("Notifications"));
    expect(notices.getByText(/further back than CtrlCenter reads/)).toBeTruthy();
    expect(notices.getByText("None among the latest unread.")).toBeTruthy();
  });

  it("lists each disk with its trouble, its heat, or that it's spun down, by kind", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    mount(data());
    const disks = within(section("Disks"));
    expect(disks.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Parity", "Data", "Pools"]);
    expect(within(disks.getByText("Disk 2").closest("li")!).getByText("12 errors")).toBeTruthy();
    expect(within(disks.getByText("Disk 1").closest("li")!).getByText("51°C")).toBeTruthy();
    expect(within(disks.getByText("Disk 3").closest("li")!).getByText("Spun down")).toBeTruthy();
    expect(disks.getByText("1 disk with a problem.")).toBeTruthy();
  });

  it("lists the containers and the VMs", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    mount(data());
    const containers = within(section("Containers"));
    expect(containers.getByText("Exited (137) 2 days ago")).toBeTruthy();
    expect(within(containers.getByText("nextcloud").closest("li")!).getByText("Update")).toBeTruthy();
    const vms = within(section("VMs"));
    expect(vms.getByText("Shut off")).toBeTruthy();
  });

  it("says what it couldn't read, and a stopped array", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    mount(
      data({
        array: { state: "TOO_MANY_MISSING_DISKS", started: false, size: null, used: null, free: null, usedRatio: null },
        containers: [],
        containerTotals: { running: 0, paused: 0, stopped: 0, unhealthy: 0, total: 0 },
        unread: ["containers"],
        vms: null,
      })
    );
    expect(screen.getByText("Too many disks are missing")).toBeTruthy();
    expect(screen.getByText("The array is stopped, so there's no space to count.")).toBeTruthy();
    expect(within(section("Containers")).getByText(/Docker may be off/)).toBeTruthy();
    expect(within(section("VMs")).getByText(/the VM Manager may be off/)).toBeTruthy();
  });

  it("is read-only until actions are on, and says where they're turned on", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    mount(data());
    expect(screen.queryByRole("button", { name: /^(Start|Stop|Restart) / })).toBeNull();
    expect(screen.getByRole("link", { name: "Allow actions from the dashboard" }).getAttribute("href")).toBe("/admin/integrations?edit=unraid&section=dashboard");
  });

  it("stops a container once asked, and starts a stopped one without asking", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string) => (url === "/api/monitor/action" ? Response.json({ ok: true }) : Response.json({})));
    vi.stubGlobal("fetch", fetchMock);
    mount(data(), true);
    await user.click(within(rowOf("nextcloud")).getByRole("button", { name: "Stop nextcloud" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Stop" }));
    await user.click(within(rowOf("minecraft")).getByRole("button", { name: "Start minecraft" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const sent = fetchMock.mock.calls.filter(([url]) => url === "/api/monitor/action").map((c) => JSON.parse(String((c as unknown as [string, RequestInit])[1].body)));
    expect(sent).toEqual([
      { integration: "unraid", service: "unraid", action: "stop", container: "server:nextcloud" },
      { integration: "unraid", service: "unraid", action: "start", container: "server:minecraft" },
    ]);
  });

  it("says under the container why Unraid refused", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/api/monitor/action"
          ? Response.json({ error: "The API key can't restart containers: in Unraid, give it Docker's update permission, or the Admin role" }, { status: 502 })
          : Response.json({})
      )
    );
    mount(data(), true);
    await user.click(within(rowOf("nextcloud")).getByRole("button", { name: "Restart nextcloud" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Restart" }));
    expect((await within(rowOf("nextcloud")).findByRole("alert")).textContent).toMatch(/give it Docker's update permission/);
  });
});
