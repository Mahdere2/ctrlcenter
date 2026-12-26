import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { AppMonitoring } from "./AppPanes";
import { BLANK_APP, type AppDraft } from "./appDraft";

vi.mock("@/components/PrefsProvider", async (original) => ({
  ...(await original<typeof import("@/components/PrefsProvider")>()),
  useLocalePrefs: () => ({ timezone: "UTC" }),
}));

const mount = (status: { up: boolean; status: number | null; ms: number }, expectStatus = "") =>
  render(
    <AppMonitoring
      d={{ ...BLANK_APP, name: "Sonarr", url: "https://sonarr.lan", monitor: true, checkType: "http", expectStatus, upMode: expectStatus ? "ok" : "any" }}
      set={() => {}}
      id={null}
      status={status}
      statusLoaded
      pushToken=""
      checksOn
      defaultInterval={5}
      confirmations={2}
      advancedOpen={false}
      onAdvancedOpen={() => {}}
    />
  );

// #667: the "Any response" hint says when the last check passed on a proxy's
// error, and what to choose instead.
describe("the app editor's check, on a proxy's error", () => {
  it("says the last check passed on the proxy's 502", () => {
    mount({ up: true, status: 502, ms: 9 });
    expect(screen.getByText(/Its last check got HTTP 502 from a proxy.*Choose 2xx & 3xx to count this as down\./)).toBeTruthy();
  });

  it("keeps the usual hint otherwise", () => {
    mount({ up: true, status: 200, ms: 9 });
    expect(screen.getByText(/Any reachable host counts as up/)).toBeTruthy();
  });
});

// #966: Retries are quick tries inside one check, and Confirmations count whole
// checks, so a reader coming from Kuma can tell how many failures an alert takes.
// #1144: for the settings in the fields, not an example's.
describe("the app editor's check, on retries and confirmations", () => {
  const Editor = ({ start = {}, confirmations = 2 }: { start?: Partial<AppDraft>; confirmations?: number | null }) => {
    const [d, set] = useState<AppDraft>({ ...BLANK_APP, name: "Kuma import", url: "https://kuma.lan", monitor: true, ...start });
    return (
      <AppMonitoring
        d={d}
        set={set}
        id={null}
        status={undefined}
        statusLoaded
        pushToken=""
        checksOn
        defaultInterval={5}
        confirmations={confirmations}
        advancedOpen
        onAdvancedOpen={() => {}}
      />
    );
  };
  const field = (name: string) => screen.getByRole("spinbutton", { name });
  const describedBy = (el: HTMLElement) =>
    (el.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent);
  const heard = () => screen.getByText(/^As set, /).textContent;

  it("says how long the app is down before an alert, as the fields stand", () => {
    render(<Editor />);
    expect(heard()).toBe(
      "As set, it can be down for 5 to 10 minutes before an alert goes out: 2 checks in a row have to fail. Confirmations before down, on Alerts, sets how many."
    );
    fireEvent.change(field("Retries"), { target: { value: "2" } });
    fireEvent.change(field("Interval (min)"), { target: { value: "15" } });
    expect(heard()).toMatch(/down for 15 to 30 minutes before an alert goes out: 2 checks in a row have to fail, all 3 tries of each\./);
  });

  it("says it for a push check from when its job was due", () => {
    render(<Editor start={{ checkType: "push", interval: "1440" }} />);
    expect(heard()).toMatch(/^As set, an alert goes out 6 to 11 minutes after a missed run was due: 2 checks in a row have to fail\./);
  });

  it("says nothing of an alert with alerts off", () => {
    render(<Editor confirmations={null} />);
    expect(screen.queryByText(/^As set, /)).toBeNull();
  });

  it("describes each field by its own hint", () => {
    render(<Editor />);
    expect(describedBy(field("Interval (min)"))).toEqual(["How often it's checked."]);
    expect(describedBy(field("Timeout (s)"))).toEqual(["How long a try waits for an answer."]);
    expect(describedBy(field("Retries"))).toEqual(["Quick extra tries before a check fails."]);
  });

  it("marks a number out of range, and says so by the field", () => {
    render(<Editor />);
    const retries = field("Retries");
    fireEvent.change(retries, { target: { value: "9" } });
    expect(retries.getAttribute("aria-invalid")).toBe("true");
    expect(describedBy(retries)).toContain("Enter a whole number from 0 to 5.");
    fireEvent.change(retries, { target: { value: "3" } });
    expect(retries.hasAttribute("aria-invalid")).toBe(false);
  });

  // How often a job runs isn't how often CtrlCenter checks: Hourly left an
  // app checked once an hour, and Weekly came back as Daily.
  it("keeps how often a job runs apart from how often another check is made, there and back", () => {
    const method = (value: string) => fireEvent.change(screen.getByRole("combobox", { name: "Check method" }), { target: { value } });
    const run = () => screen.getByRole("group", { name: "How often its job runs" }).querySelector('[aria-pressed="true"]')?.textContent;
    for (const [interval, label] of [["60", "Hourly"], ["10080", "Weekly"]]) {
      const { unmount } = render(<Editor start={{ checkType: "push", interval }} />);
      method("http");
      expect((field("Interval (min)") as HTMLInputElement).value).toBe("");
      expect(field("Interval (min)").hasAttribute("aria-invalid")).toBe(false);
      method("push");
      expect(run()).toBe(label);
      unmount();
    }
    // One with an interval of its own: its job's is Daily to begin with.
    render(<Editor start={{ checkType: "http", interval: "1" }} />);
    method("push");
    expect(run()).toBe("Daily");
    method("tcp");
    expect((field("Interval (min)") as HTMLInputElement).value).toBe("1");
  });
});

// #666: a name CtrlCenter's server can't resolve points to the documentation.
describe("the app editor's check, on a name not found", () => {
  beforeEach(() => vi.stubGlobal("fetch", vi.fn(async () => Response.json({}))));
  afterEach(() => vi.unstubAllGlobals());
  const down = { up: false, status: null, ms: 5000, reason: "Name not found" };
  const draft = (checkType: "http" | "dns") => ({ ...BLANK_APP, name: "Plex", url: "https://plex.lan", monitor: true, checkType, upMode: "ok" as const });
  const open = (checkType: "http" | "dns", status = down) =>
    render(
      <AppMonitoring
        d={draft(checkType)}
        set={() => {}}
        id="plex"
        status={status}
        statusLoaded
        pushToken=""
        checksOn
        defaultInterval={5}
        confirmations={2}
        advancedOpen={false}
        onAdvancedOpen={() => {}}
      />
    );

  it("says why, and links to split-horizon DNS", () => {
    open("http");
    expect(screen.getByText(/Name not found/)).toBeTruthy();
    const link = screen.getByRole("link", { name: "The documentation" });
    expect(link.getAttribute("href")).toBe("https://boostctrl.github.io/ctrlcenter/start/troubleshooting/#every-app-is-down-at-once");
  });

  it("leaves it out for a DNS check, about the server it tests", () => {
    open("dns");
    expect(screen.queryByRole("link", { name: "The documentation" })).toBeNull();
  });

  it("leaves it out for a refused connection", () => {
    open("http", { ...down, reason: "Connection refused" });
    expect(screen.queryByRole("link", { name: "The documentation" })).toBeNull();
  });
});

// #873, #775: how often its job runs, before the app is saved and after.
describe("the app editor's push check", () => {
  const Push = ({ pushToken = "", start = {}, id = null }: { pushToken?: string; start?: Partial<AppDraft>; id?: string | null }) => {
    const [d, set] = useState<AppDraft>({ ...BLANK_APP, name: "Backups", url: "https://nas.lan", monitor: true, ...start });
    return (
      <>
        <AppMonitoring
          d={d}
          set={set}
          id={id}
          status={undefined}
          statusLoaded
          pushToken={pushToken}
          checksOn
          defaultInterval={5}
          confirmations={2}
          advancedOpen
          onAdvancedOpen={() => {}}
        />
        <output>{d.interval}</output>
      </>
    );
  };
  const interval = () => screen.getByRole("status").textContent;
  const runs = (name: string) => within(screen.getByRole("group", { name: "How often its job runs" })).getByRole("button", { name });

  it("starts at daily, a backup's, and takes another by its name or in minutes", () => {
    render(<Push />);
    fireEvent.change(screen.getByRole("combobox", { name: "Check method" }), { target: { value: "push" } });
    expect(interval()).toBe("1440");
    expect(runs("Daily").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(runs("Weekly"));
    expect(interval()).toBe("10080");
    expect(screen.queryByLabelText("Minutes between runs")).toBeNull();
    fireEvent.click(runs("Custom"));
    fireEvent.change(screen.getByLabelText("Minutes between runs"), { target: { value: "60" } });
    // Still open to type in, though it has a name of its own.
    expect(interval()).toBe("60");
    expect(runs("Custom").getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByLabelText("Push URL")).toBeNull();
    screen.getByText(/Add the app to get its push URL/);
  });

  it("says an app already here gets its push URL by being saved (#1342)", () => {
    render(<Push id="backups" start={{ checkType: "push" }} />);
    screen.getByText(/Its push URL is here once this is saved/);
    expect(screen.queryByText(/Add the app/)).toBeNull();
  });

  it("shows one at the site's interval as it is, and leaves it", () => {
    render(<Push pushToken="tok123" start={{ checkType: "push" }} />);
    expect(runs("Custom").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByLabelText<HTMLInputElement>("Minutes between runs").placeholder).toBe("5 (the site's interval)");
    expect(interval()).toBe("");
    screen.getByText(/Have your job call it each time it runs/);
  });

  it("asks for nothing a push check has no use for", () => {
    render(<Push pushToken="tok123" start={{ checkType: "push" }} />);
    expect(screen.queryByText("Advanced check settings")).toBeNull();
    expect(screen.queryByLabelText("Timeout (s)")).toBeNull();
    expect(screen.queryByLabelText("Retries")).toBeNull();
  });
});

// #875: a ping's reason came with no next step.
describe("the app editor's ping check, when it fails", () => {
  beforeEach(() => vi.stubGlobal("fetch", vi.fn(async () => Response.json({}))));
  afterEach(() => vi.unstubAllGlobals());
  const ping = (reason: string) =>
    render(
      <AppMonitoring
        d={{ ...BLANK_APP, name: "Router", url: "http://192.168.1.1", monitor: true, checkType: "icmp" }}
        set={() => {}}
        id="router"
        status={{ up: false, status: null, ms: 5, reason }}
        statusLoaded
        pushToken=""
        checksOn
        defaultInterval={5}
        confirmations={2}
        advancedOpen={false}
        onAdvancedOpen={() => {}}
      />
    );

  it.each([
    ["No ping command here", /install your system's ping, or use a TCP check/],
    ["Ping isn't allowed here", /set the net\.ipv4\.ping_group_range sysctl/],
    ["No reply in 5s", /set not to answer pings/],
  ])("says what to do about %s", (reason, step) => {
    ping(reason);
    screen.getByText(step);
    expect(screen.getByRole("link", { name: "The documentation" }).getAttribute("href")).toBe(
      "https://boostctrl.github.io/ctrlcenter/start/troubleshooting/#a-ping-check-is-down"
    );
  });
});

// #974's try-out: "Port not allowed for web requests" said nothing of the
// check method that can watch such a port.
describe("the app editor's web check, on a port it won't ask", () => {
  beforeEach(() => vi.stubGlobal("fetch", vi.fn(async () => Response.json({}))));
  afterEach(() => vi.unstubAllGlobals());
  const web = (reason: string) =>
    render(
      <AppMonitoring
        d={{ ...BLANK_APP, name: "Old NAS", url: "http://127.0.0.1:9", monitor: true, checkType: "http" }}
        set={() => {}}
        id="old-nas"
        status={{ up: false, status: null, ms: 5, reason }}
        statusLoaded
        pushToken=""
        checksOn
        defaultInterval={5}
        confirmations={2}
        advancedOpen={false}
        onAdvancedOpen={() => {}}
      />
    );

  it("says to pick TCP port", () => {
    web("Port not allowed for web requests");
    screen.getByText(/doesn't make web requests to this port\. Pick/);
  });

  it("says nothing of it for another reason", () => {
    web("Couldn't connect");
    expect(screen.queryByText(/doesn't make web requests to this port/)).toBeNull();
  });
});
