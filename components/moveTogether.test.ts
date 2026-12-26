import { describe, expect, it } from "vitest";
import { gatherAt, placeAmong, stepTogether } from "./moveTogether";

// Several cards moved as one (#830).
const list = [..."abcdef"];
const move = (members: string) => (x: string) => members.includes(x);

describe("stepTogether", () => {
  it("passes the next card that isn't one of them, keeping their order", () => {
    expect(stepTogether(list, move("bc"), 1).join("")).toBe("adbcef");
    expect(stepTogether(list, move("bc"), -1).join("")).toBe("bcadef");
  });
  it("brings ones apart together at the end they move toward", () => {
    expect(stepTogether(list, move("be"), 1).join("")).toBe("acdfbe");
    expect(stepTogether(list, move("be"), -1).join("")).toBe("beacdf");
  });
  it("stops at the ends", () => {
    expect(stepTogether(list, move("ab"), -1)).toEqual(list);
    expect(stepTogether(list, move("ef"), 1)).toEqual(list);
    expect(stepTogether(list, move("abcdef"), 1)).toEqual(list);
  });
});

describe("gatherAt", () => {
  it("lands them all where the one held was dropped", () => {
    expect(gatherAt(list, move("ae"), 4, 2).join("")).toBe("baecdf");
    expect(gatherAt(list, move("ab"), 0, 5).join("")).toBe("cdefab");
  });
});

// #828's try-out: a card hidden after Calendar came back above it, once
// another had moved past them both.
describe("placeAmong", () => {
  // Hidden ones are in capitals.
  const place = (all: string, shown: string, moved: string) => placeAmong([...all], [...shown], (x) => moved.includes(x)).join("");
  it("moves the ones that moved, and leaves hidden ones by their neighbors", () => {
    expect(place("cNt", "tc", "t")).toBe("tcN");
    expect(place("abcXY", "cab", "c")).toBe("cabXY");
    expect(place("aXbc", "bca", "a")).toBe("Xbca");
    expect(place("Xab", "ba", "b")).toBe("Xba");
  });
  it("keeps several together", () => {
    expect(place("aXbcd", "cdab", "cd")).toBe("cdaXb");
    expect(place("aXbcdY", "cdab", "ab")).toBe("XcdabY");
  });
});
