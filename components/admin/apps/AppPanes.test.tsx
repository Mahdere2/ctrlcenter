import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { AppMonitoring } from "./AppPanes";
import { BLANK_APP } from "./appDraft";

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
describe("the app editor's check, on retries and confirmations", () => {
  it("says a retry happens inside one check", () => {
    render(
      <AppMonitoring
        d={{ ...BLANK_APP, name: "Kuma import", url: "https://kuma.lan", monitor: true, checkType: "http", upMode: "ok", retries: "2" }}
        set={() => {}}
        id={null}
        status={{ up: true, status: 200, ms: 9 }}
        statusLoaded
        pushToken=""
        checksOn
        defaultInterval={5}
        advancedOpen
        onAdvancedOpen={() => {}}
      />
    );
    // With the sum worked out, as Confirmations' hint has it (#966's try-out).
    expect(screen.getByText(/one try plus its Retries.*Retries 2 with Confirmations 2 is six failed tries/)).toBeTruthy();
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

// #873: a push check's interval, before the app is saved and under Advanced.
describe("the app editor's push check", () => {
  const push = (pushToken: string) =>
    render(
      <AppMonitoring
        d={{ ...BLANK_APP, name: "Backups", url: "https://nas.lan", monitor: true, checkType: "push" }}
        set={() => {}}
        id={null}
        status={undefined}
        statusLoaded
        pushToken={pushToken}
        checksOn
        defaultInterval={5}
        advancedOpen
        onAdvancedOpen={() => {}}
      />
    );

  it("says how to set the interval while the app is being added", () => {
    push("");
    expect(screen.queryByLabelText("Push URL")).toBeNull();
    screen.getByText(/Add the app to get its push URL.*Set the interval under Advanced to how often it runs.*1440 for once a day/);
  });

  it("asks only for the interval under Advanced, and says what it means for a job", () => {
    push("tok123");
    screen.getByText(/Have your job call it each time it runs.*and set the interval under Advanced/);
    screen.getByLabelText("Interval (min)");
    expect(screen.queryByLabelText("Timeout (s)")).toBeNull();
    expect(screen.queryByLabelText("Retries")).toBeNull();
    screen.getByText(/^How often your job runs, in minutes/);
    expect(screen.queryByText(/How often this app is checked/)).toBeNull();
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
