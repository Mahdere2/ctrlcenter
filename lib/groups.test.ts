import { describe, it, expect } from "vitest";
import { allTags, appMatches, findGroupByName, groupBookmarks, groupName, groupUsage, remapWidgetGroups, statusMatches, widgetGroupFilter } from "./groups";
import { appItemSchema, boardApps, bookmarkItemSchema, newInstance } from "./schema";

// Groups and filters (#299).
const groups = [
  { id: "media", name: "Media" },
  { id: "dev", name: "Dev" },
];
const app = (over: Record<string, unknown>) =>
  appItemSchema.parse({ id: "a", name: "A", url: "https://a.com", ...over });
const bm = (id: string, group: string) => bookmarkItemSchema.parse({ id, group, name: id, url: "https://x.com" });

describe("group lookups", () => {
  it("names a group, an unknown id and none", () => {
    expect(groupName(groups, "dev")).toBe("Dev");
    expect(groupName(groups, "gone")).toBe("gone");
    expect(groupName(groups, "")).toBe("Other");
  });

  it("finds a group by name in any case, ignoring spaces", () => {
    expect(findGroupByName(groups, "  media ")?.id).toBe("media");
    expect(findGroupByName(groups, "")).toBeUndefined();
  });
});

describe("groupBookmarks", () => {
  it("orders groups by the list, then unknown ones first-seen, keeping item order", () => {
    const out = groupBookmarks([bm("1", "x"), bm("2", "dev"), bm("3", "media"), bm("4", "dev")], groups);
    expect(out.map((g) => [g.id, g.name, g.items.map((i) => i.id)])).toEqual([
      ["media", "Media", ["3"]],
      ["dev", "Dev", ["2", "4"]],
      ["x", "x", ["1"]],
    ]);
  });
});

describe("appMatches", () => {
  const any = { group: "", tag: "", private: "any" as const };
  it("filters by group, tag (any case) and privacy", () => {
    const a = app({ group: "media", tags: ["Video"], private: true });
    expect(appMatches(a, any)).toBe(true);
    expect(appMatches(a, { ...any, group: "dev" })).toBe(false);
    expect(appMatches(a, { ...any, tag: "video" })).toBe(true);
    expect(appMatches(a, { ...any, tag: "audio" })).toBe(false);
    expect(appMatches(a, { ...any, private: "hide" })).toBe(false);
    expect(appMatches(a, { ...any, private: "only" })).toBe(true);
    expect(appMatches(app({}), { ...any, private: "only" })).toBe(false);
  });

  // #662: a check alone is on no card, whatever the filter.
  it("takes no app that's off boards, and an app from before the setting is on them", () => {
    expect(app({}).onBoards).toBe(true);
    const check = app({ group: "media", onBoards: false });
    expect(appMatches(check, any)).toBe(false);
    expect(appMatches(check, { ...any, group: "media" })).toBe(false);
    expect(appItemSchema.parse({ id: "a", name: "A", url: "https://a.com", onBoards: "no" }).onBoards).toBe(true);
    // The favorites and the search take the same apps.
    expect(boardApps([app({ id: "tile" }), app({ id: "check", onBoards: false })]).map((a) => a.id)).toEqual(["tile"]);
  });

  // #775: a push check may have no address, and a tile opens one.
  it("takes no app without an address to open, whatever its switch says", () => {
    const job = app({ id: "job", url: "", checkType: "push", group: "media" });
    expect(job.onBoards).toBe(true);
    expect(appMatches(job, any)).toBe(false);
    expect(boardApps([app({ id: "tile" }), job]).map((a) => a.id)).toEqual(["tile"]);
    // A status card shows it.
    expect(statusMatches(job, { group: "media", tag: "", apps: [] })).toBe(true);
  });
});

// #1227: a status card's filter.
describe("statusMatches", () => {
  const any = { group: "", tag: "", apps: [] as string[] };
  it("goes by group and tag, or by the apps picked alone", () => {
    const a = app({ id: "plex", group: "media", tags: ["Video"] });
    expect(statusMatches(a, any)).toBe(true);
    expect(statusMatches(a, { ...any, group: "media", tag: "video" })).toBe(true);
    expect(statusMatches(a, { ...any, group: "media", tag: "audio" })).toBe(false);
    expect(statusMatches(a, { ...any, apps: ["nas"] })).toBe(false);
    expect(statusMatches(a, { group: "dev", tag: "", apps: ["plex"] })).toBe(true);
    // A check alone is on the Status page, so it's on a card about status.
    expect(statusMatches(app({ group: "media", onBoards: false }), { ...any, group: "media" })).toBe(true);
  });
});

describe("tags and usage", () => {
  it("lists tags once, first-seen", () => {
    expect(allTags([app({ tags: ["b", "A"] }), app({ tags: ["a", "c"] })])).toEqual(["b", "A", "c"]);
  });

  it("counts apps and bookmarks per group", () => {
    const usage = groupUsage([app({ group: "dev" }), app({})], [bm("1", "dev"), bm("2", "media")]);
    expect(usage.get("dev")).toEqual({ apps: 1, bookmarks: 1, widgets: 0 });
    expect(usage.get("media")).toEqual({ apps: 0, bookmarks: 1, widgets: 0 });
    expect(usage.has("")).toBe(false);
  });
});

describe("widget filters as uses, and a merge's remap (#398)", () => {
  // #1227: merging Media into Streaming left the card about no app.
  it("counts and moves a status card's group too", () => {
    const card = { ...newInstance("status", "s"), filter: { group: "media", tag: "", apps: [] } };
    expect(groupUsage([], [], [card]).get("media")?.widgets).toBe(1);
    expect(remapWidgetGroups([card], { media: "streaming" }).map(widgetGroupFilter)).toEqual(["streaming"]);
  });

  it("counts the apps and bookmarks widgets filtered to a group", () => {
    const apps = [{ group: "media" }];
    const widgets = [
      { ...newInstance("apps", "a"), filter: { ...newInstance("apps", "a").filter, group: "media" } },
      { ...newInstance("bookmarks", "b"), filter: { ...newInstance("bookmarks", "b").filter, group: "infra" } },
      newInstance("notes", "n"),
    ];
    const usage = groupUsage(apps, [], widgets);
    expect(usage.get("media")).toEqual({ apps: 1, bookmarks: 0, widgets: 1 });
    expect(usage.get("infra")).toEqual({ apps: 0, bookmarks: 0, widgets: 1 });
    expect(remapWidgetGroups(widgets, { media: "streaming" }).map(widgetGroupFilter)).toEqual(["streaming", "infra", ""]);
    expect(remapWidgetGroups(widgets, {})).toBe(widgets);
  });
});
