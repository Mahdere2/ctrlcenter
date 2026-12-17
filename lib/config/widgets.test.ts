import { describe, it, expect } from "vitest";
import { boardsSchema, newInstance, type WidgetInstance } from "../schema";
import { calendarSpot } from "./widgets";

// Where a calendar added from the calendar page goes (#839): the board the
// admin chose, or the one the page offered first, and on it a Calendar card
// waiting for an address, whose events only that board's audience sees.
const cal = (id: string, url = "", over: { username?: string; password?: string } = {}) => ({ ...newInstance("calendar", id), url, ...over }) as WidgetInstance;
const rows = (...ids: (string | [string, "hidden"])[]) => ({
  sections: ids.map((r) => (typeof r === "string" ? { widget: r } : { widget: r[0], hidden: true })),
});
const site = (boards: { id: string; visibility?: string; layout: ReturnType<typeof rows> }[], widgets: WidgetInstance[]) => ({
  boards: boardsSchema.parse(boards),
  widgets,
});

describe("where a calendar added from the calendar page goes (#839)", () => {
  it("offers the first board with a card waiting, else the first board", () => {
    const waiting = site(
      [
        { id: "home", layout: rows("full") },
        { id: "infra", visibility: "private", layout: rows("empty") },
      ],
      [cal("full", "https://cal.example.test/a.ics"), cal("empty")]
    );
    expect(calendarSpot(waiting)).toMatchObject({ board: { id: "infra" }, waiting: { id: "empty" } });
    const none = site([{ id: "home", layout: rows("full") }, { id: "infra", layout: rows() }], [cal("full", "https://cal.example.test/a.ics")]);
    expect(calendarSpot(none)?.board.id).toBe("home");
    expect(calendarSpot(none)?.waiting).toBeUndefined();
  });

  it("puts it on the board chosen, taking a card waiting there, or a new one", () => {
    const config = site(
      [
        { id: "home", layout: rows("stock") },
        { id: "infra", visibility: "private", layout: rows("ops") },
        { id: "hall", layout: rows() },
      ],
      [cal("stock"), cal("ops")]
    );
    expect(calendarSpot(config, "infra")).toMatchObject({ board: { id: "infra" }, waiting: { id: "ops" } });
    expect(calendarSpot(config, "hall")).toMatchObject({ board: { id: "hall" } });
    expect(calendarSpot(config, "hall")?.waiting).toBeUndefined();
    expect(calendarSpot(config, "attic")).toBeNull();
  });

  it("never takes a card with a sign-in of its own, or 2.x's, whose password the environment gives", () => {
    const config = site(
      [{ id: "home", layout: rows("calendar", "signed", "keyed", "plain") }],
      [cal("calendar"), cal("signed", "", { username: "alice" }), cal("keyed", "", { password: "hunter2" }), cal("plain")]
    );
    expect(calendarSpot(config)).toMatchObject({ board: { id: "home" }, waiting: { id: "plain" } });
    const none = site([{ id: "home", layout: rows("calendar", "signed") }], [cal("calendar"), cal("signed", "", { username: "alice" })]);
    expect(calendarSpot(none, "home")?.waiting).toBeUndefined();
  });

  it("never takes a card that's hidden, or that's on another board too, so who sees it is who can open the one named", () => {
    const config = site(
      [
        { id: "home", layout: rows("shared") },
        { id: "infra", visibility: "private", layout: rows(["tucked", "hidden"], "shared") },
      ],
      [cal("shared"), cal("tucked")]
    );
    expect(calendarSpot(config, "infra")?.waiting).toBeUndefined();
    expect(calendarSpot(config, "home")?.waiting).toBeUndefined();
    expect(calendarSpot(config)).toMatchObject({ board: { id: "home" } });
    expect(calendarSpot(config)?.waiting).toBeUndefined();
  });
});
