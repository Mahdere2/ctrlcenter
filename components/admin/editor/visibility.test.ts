import { describe, it, expect } from "vitest";
import {
  NEW_ITEM_VISIBILITY,
  finds,
  storedAudience,
  visibilityLevel,
  visibilityOf,
  visibilitySummary,
  withLevel,
} from "./visibility";

// Who sees an app or bookmark (#423), with the members' level (#720).
describe("an item's visibility, as its editor holds it", () => {
  it("reads each stored level", () => {
    const level = (item: Parameters<typeof visibilityOf>[0]) => visibilityLevel(visibilityOf(item));
    expect(level({ private: false })).toBe("everyone");
    expect(level({ private: true })).toBe("admins");
    expect(level({ private: true, audience: { users: [], groups: [] } })).toBe("admins");
    expect(level({ private: true, audience: { groups: ["family"] } })).toBe("some");
    expect(level({ private: true, audience: { members: true } })).toBe("members");
    // For members, whoever else it names.
    expect(level({ private: true, audience: { members: true, users: ["sam"] } })).toBe("members");
    expect(level({ private: false, audience: { members: true } })).toBe("everyone");
  });

  it("starts a new item at members", () => {
    expect(visibilityLevel(NEW_ITEM_VISIBILITY)).toBe("members");
    expect(storedAudience(NEW_ITEM_VISIBILITY)).toEqual({ members: true });
  });

  it("stores only what the level picked needs, and keeps the people chosen to pick again", () => {
    const some = visibilityOf({ private: true, audience: { users: ["sam"] } });
    const members = withLevel(some, "members");
    expect(storedAudience(members)).toEqual({ members: true });
    expect(storedAudience(withLevel(members, "some"))).toEqual({ users: ["sam"] });
    expect(withLevel(members, "everyone").private).toBe(false);
    expect(storedAudience(withLevel(members, "everyone"))).toBeNull();
    expect(storedAudience(withLevel(members, "admins"))).toBeNull();
    // Chosen, with nobody ticked yet: admins only, as stored.
    expect(storedAudience(withLevel(NEW_ITEM_VISIBILITY, "some"))).toBeNull();
  });

  // #1101: a list's filter finds who sees one, without a couple of letters
  // of a name bringing up everything.
  it("is found by who sees it, typed as the list says it", () => {
    const items = [
      { name: "Plex", private: false },
      { name: "OneDrive", private: true, audience: { members: true } },
      { name: "phpMyAdmin", private: true },
      { name: "Router", private: true, audience: { users: ["a", "b"] } },
    ];
    const found = (q: string, from = items) => from.filter(finds(from, q, (i) => [i.name])).map((i) => i.name);
    expect(found("")).toHaveLength(4);
    expect(found("Everyone")).toEqual(["Plex"]);
    expect(found("members")).toEqual(["OneDrive"]);
    expect(found("admins")).toEqual(["phpMyAdmin", "Router"]);
    expect(found("admins only")).toEqual(["phpMyAdmin"]);
    // By name first: "admin" isn't every app only admins see.
    expect(found("admin")).toEqual(["phpMyAdmin"]);
    expect(found("one")).toEqual(["OneDrive"]);
    // Half typed, on the way there.
    expect(found("mem")).toEqual(["OneDrive"]);
    expect(found("eve")).toEqual(["Plex"]);
    expect(found("only")).toEqual([]);
  });

  it("sums each level up in a word or three", () => {
    expect(visibilitySummary(visibilityOf({ private: false }))).toBe("Everyone");
    expect(visibilitySummary(visibilityOf({ private: true, audience: { members: true } }))).toBe("Members");
    expect(visibilitySummary(visibilityOf({ private: true }))).toBe("Admins only");
    expect(visibilitySummary(visibilityOf({ private: true, audience: { users: ["sam"], groups: ["family"] } }))).toBe("Admins and 2 more");
  });
});
