import { describe, it, expect } from "vitest";
import { onlyForOthers, rowsFor } from "./board-rows";
import { resolveLayout } from "./layout";
import { widgetInstanceSchema, type Config } from "./schema";

// The rows a board shows a visitor, a member and an admin (#299, #451): the
// layout a 2.x install gets from the 3.0 upgrade, an apps widget hiding
// private apps beside a "Private Applications" one showing only them.
const instances: Config["widgets"] = [
  widgetInstanceSchema.parse({ id: "greeting", type: "greeting" }),
  widgetInstanceSchema.parse({ id: "apps", type: "apps", filter: { private: "hide" } }),
  widgetInstanceSchema.parse({ id: "apps-private", type: "apps", title: "Private Applications", filter: { private: "only" } }),
  widgetInstanceSchema.parse({ id: "health", type: "api", visibility: "admin" }),
];
const sections = [
  { widget: "greeting", span: 24 },
  { widget: "apps", span: 24 },
  { widget: "apps-private", span: 24 },
  { widget: "health", span: 24, hidden: true },
];
const resolved = resolveLayout(sections, instances);
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe("rowsFor", () => {
  it("keeps the private-only apps widget off a visitor's page, who has no private app", () => {
    expect(ids(rowsFor(resolved, instances, [{ private: false }], "visitor"))).toEqual(["greeting", "apps"]);
  });

  it("shows it to a member with a private app shared with them (#451)", () => {
    expect(ids(rowsFor(resolved, instances, [{ private: false }, { private: true }], "member"))).toEqual([
      "greeting",
      "apps",
      "apps-private",
    ]);
  });

  it("still withholds it from a member with no private app shared", () => {
    expect(ids(rowsFor(resolved, instances, [{ private: false }], "member"))).not.toContain("apps-private");
  });

  // #1165: an integration tile set to "Members".
  it("shows a members' integration tile to anyone signed in, and not to a visitor", () => {
    const tiles: Config["widgets"] = [
      widgetInstanceSchema.parse({ id: "media", type: "integration", integration: "plex", visibility: "members" }),
      widgetInstanceSchema.parse({ id: "arr", type: "integration", integration: "sonarr", visibility: "admin" }),
      widgetInstanceSchema.parse({ id: "dns", type: "integration", integration: "adguard", visibility: "public" }),
    ];
    const rows = resolveLayout(tiles.map((w) => ({ widget: w.id, span: 8 })), tiles);
    expect(ids(rowsFor(rows, tiles, [], "visitor"))).toEqual(["dns"]);
    expect(ids(rowsFor(rows, tiles, [], "member"))).toEqual(["media", "dns"]);
    expect(ids(rowsFor(rows, tiles, [], "admin"))).toEqual(["media", "arr", "dns"]);
  });

  it("drops hidden rows and admin-only widgets for everyone but an admin, who gets every row", () => {
    expect(ids(rowsFor(resolved, instances, [{ private: true }], "member"))).not.toContain("health");
    expect(ids(rowsFor(resolved, instances, [], "admin"))).toEqual(["greeting", "apps", "apps-private", "health"]);
  });
});

// A board whose cards are all for someone else (#1172): left out of that
// viewer's menu, where it would open on nothing for them.
describe("onlyForOthers", () => {
  const tiles: Config["widgets"] = [
    widgetInstanceSchema.parse({ id: "plex", type: "integration", integration: "plex", visibility: "members" }),
    widgetInstanceSchema.parse({ id: "nas", type: "integration", integration: "nas", visibility: "admin" }),
    widgetInstanceSchema.parse({ id: "pihole", type: "integration", integration: "pihole", visibility: "public" }),
    widgetInstanceSchema.parse({ id: "greeting", type: "greeting" }),
  ];
  const board = (...ids: string[]) => resolveLayout(ids.map((widget) => ({ widget })), tiles);

  it("is true for a visitor when every card is for members or admins", () => {
    expect(onlyForOthers(board("plex", "nas"), tiles, "visitor")).toBe(true);
    expect(onlyForOthers(board("plex", "nas"), tiles, "member")).toBe(false);
    expect(onlyForOthers(board("nas"), tiles, "member")).toBe(true);
  });

  it("is false when anything on it is theirs, for an admin, and for an empty board", () => {
    expect(onlyForOthers(board("plex", "pihole"), tiles, "visitor")).toBe(false);
    expect(onlyForOthers(board("nas", "greeting"), tiles, "visitor")).toBe(false);
    expect(onlyForOthers(board("nas"), tiles, "admin")).toBe(false);
    expect(onlyForOthers(board(), tiles, "visitor")).toBe(false);
  });
});
