import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { useScratchConfig, request, adminSession, memberSession, staleSession } from "@/lib/testing/routes";

// Adding a calendar from the calendar page (#839).
let route: typeof import("./route");
let config: typeof import("@/lib/config");
let session: string;

const ICS = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:1", "SUMMARY:Dentist", "DTSTART:20990105T100000Z", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
const FEED = "https://cal.example.test/family.ics";

beforeAll(async () => {
  await useScratchConfig();
  vi.stubEnv("ADMIN_PASSWORD", "pw");
  route = await import("./route");
  config = await import("@/lib/config");
  session = await adminSession();
});
afterEach(() => vi.unstubAllGlobals());

// `as`: a session's token, or null for none; left out, the admin's.
const post = (body: unknown, as?: string | null, headers?: Record<string, string>) =>
  route.POST(request("/api/calendar", { method: "POST", body, session: as === null ? undefined : (as ?? session), headers }));
const calendars = async () => (await config.readConfigInternal()).widgets.filter((w) => w.type === "calendar");
const answering = (body: string, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));

describe("POST /api/calendar (#839)", () => {
  it("is the admin's alone, from the site's own pages", async () => {
    answering(ICS);
    expect((await post({ url: FEED }, null)).status).toBe(401);
    expect((await post({ url: FEED }, await memberSession("sam"))).status).toBe(401);
    expect((await post({ url: FEED }, session, { "sec-fetch-site": "cross-site" })).status).toBe(401);
    expect((await calendars()).every((c) => c.type === "calendar" && c.url === "")).toBe(true);
  });

  it("refuses what isn't an address, without asking anything of it", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const url of ["", "   ", "family.ics", "ftp://cal.example.test/a.ics", "javascript:alert(1)", `https://cal.example.test/${"a".repeat(2100)}`]) {
      const res = await post({ url });
      expect(res.status, url).toBe(400);
    }
    expect((await post("nonsense")).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks a session that hasn't confirmed lately to, before it reads the address", async () => {
    const fetchMock = vi.fn(async () => new Response(ICS));
    vi.stubGlobal("fetch", fetchMock);
    const stale = await adminSession();
    await staleSession(stale);
    const res = await post({ url: FEED }, stale);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ reauthRequired: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says why an address that isn't a calendar wasn't added, and saves nothing", async () => {
    answering("<html>Sign in</html>");
    const page = await post({ url: FEED });
    expect(page.status).toBe(422);
    expect((await page.json()).error).toBe("That address didn't answer with a calendar: Not an iCalendar feed. Check it's the calendar's iCal address.");
    answering("gone", 404);
    expect((await (await post({ url: FEED })).json()).error).toContain("HTTP 404");
    expect((await calendars()).every((c) => c.type === "calendar" && c.url === "")).toBe(true);
  });

  it("puts it on a new card on the home board, never the stock card, which is 2.x's", async () => {
    answering(ICS);
    // The stock card has 2.x's id, whose password can come from the
    // environment, and here a username of its own too.
    const stock = (await config.readConfigInternal()).widgets.find((w) => w.id === "calendar")!;
    await config.saveWidget({ ...stock, username: "alice" } as typeof stock);
    const before = await config.readConfigInternal();
    const res = await post({ url: `  ${FEED}  ` });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ board: "Home", who: { level: "everyone", named: 0 }, upcoming: 1 });
    const after = await config.readConfigInternal();
    expect(after.widgets.find((w) => w.id === "calendar")).toMatchObject({ type: "calendar", url: "", username: "alice" });
    const added = after.widgets.at(-1)!;
    expect(added).toMatchObject({ type: "calendar", url: FEED, username: "", password: "" });
    expect(added.id).not.toBe("calendar");
    expect(after.widgets).toHaveLength(before.widgets.length + 1);
    expect(after.boards[0].layout.sections.at(-1)).toEqual({ widget: added.id, span: 24 });
  });

  it("won't add the same calendar twice", async () => {
    answering(ICS);
    const res = await post({ url: `${FEED}/` });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("That calendar is already on Home");
  });

  it("adds a card to the first board when none is waiting", async () => {
    answering(ICS);
    const res = await post({ url: "webcal://cal.example.test/work.ics" });
    expect(res.status).toBe(201);
    const after = await config.readConfigInternal();
    const added = after.widgets.at(-1)!;
    expect(added).toMatchObject({ type: "calendar", url: "webcal://cal.example.test/work.ics" });
    expect(added.id).toMatch(/^calendar-[0-9a-f]{8}$/);
    expect(after.boards[0].layout.sections.at(-1)).toEqual({ widget: added.id, span: 24 });
    // And the page reads both.
    const { activeCalendars } = await import("@/lib/nav");
    expect(activeCalendars(after, null).map((c) => c.url)).toEqual([FEED, "webcal://cal.example.test/work.ics"]);
  });

  it("puts it on the board chosen, and says who can open that board", async () => {
    answering(ICS);
    await config.replaceBoards([
      { id: "home", name: "Home", visibility: "public" },
      { id: "infra", name: "Infra", visibility: "private" },
      { id: "family", name: "Family", visibility: "private", audience: { members: true } },
    ]);
    const before = await config.readConfigInternal();
    const res = await post({ url: "https://cal.example.test/ops.ics", board: "infra" });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ board: "Infra", who: { level: "admins", named: 0 }, upcoming: 1 });
    const after = await config.readConfigInternal();
    const added = after.widgets.at(-1)!;
    expect(added).toMatchObject({ type: "calendar", url: "https://cal.example.test/ops.ics" });
    expect(after.boards.find((b) => b.id === "infra")!.layout.sections).toEqual([{ widget: added.id, span: 24 }]);
    // No other board took it.
    expect(after.boards.find((b) => b.id === "home")).toEqual(before.boards.find((b) => b.id === "home"));
    expect((await (await post({ url: "https://cal.example.test/kids.ics", board: "family" })).json()).who).toEqual({ level: "members", named: 0 });
  });

  it("refuses a board that isn't there, or isn't a board's name, before reading the address", async () => {
    const fetchMock = vi.fn(async () => new Response(ICS));
    vi.stubGlobal("fetch", fetchMock);
    const gone = await post({ url: "https://cal.example.test/new.ics", board: "attic" });
    expect(gone.status).toBe(400);
    expect((await gone.json()).error).toBe("That board isn't there any more. Reload the page to choose another.");
    expect((await post({ url: "https://cal.example.test/new.ics", board: 7 })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await calendars()).some((c) => c.type === "calendar" && c.url.includes("new.ics"))).toBe(false);
  });

  it("says where a calendar that's already there is: hidden there, or on no board", async () => {
    answering(ICS);
    const hidden = "https://cal.example.test/tucked.ics";
    expect((await post({ url: hidden, board: "infra" })).status).toBe(201);
    const id = (await calendars()).find((c) => c.type === "calendar" && c.url === hidden)!.id;
    const { boards } = await config.readConfigInternal();
    await config.replaceBoards(
      boards.map((b) => ({ id: b.id, name: b.name, visibility: b.visibility, layout: { sections: b.layout.sections.map((r) => (r.widget === id ? { ...r, hidden: true } : r)) } }))
    );
    const res = await post({ url: hidden });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("That calendar is already on Infra, hidden there. Show its card in Boards & widgets to put it on this page.");
    await config.replaceBoards(
      boards.map((b) => ({ id: b.id, name: b.name, visibility: b.visibility, layout: { sections: b.layout.sections.filter((r) => r.widget !== id) } }))
    );
    expect((await (await post({ url: hidden })).json()).error).toBe("That calendar is already a Calendar card, on no board. Place it on one in Boards & widgets.");
  });

  it("never sends the environment's calendar password to the address it's given", async () => {
    vi.stubEnv("CTRLCENTER_CALDAV_PASS", "env-secret");
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(new Headers(init?.headers).get("authorization")).toBeNull();
      return new Response(ICS);
    });
    vi.stubGlobal("fetch", fetchMock);
    expect((await post({ url: "https://elsewhere.example.test/a.ics" })).status).toBe(201);
    expect(fetchMock).toHaveBeenCalled();
    vi.unstubAllEnvs();
    vi.stubEnv("ADMIN_PASSWORD", "pw");
  });
});
