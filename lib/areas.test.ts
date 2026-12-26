import { describe, expect, it } from "vitest";
import { areasUsed, flowOf, gathered, joinedOnPhone, newAreaId } from "./areas";

const card = (id: string, area?: string, hidden = false) => ({ id, hidden, ...(area ? { area } : {}) });
const ids = (list: { id: string }[]) => list.map((w) => w.id).join(" ");

describe("a board's sections (#829)", () => {
  it("keeps a section's cards together, where its first one on show is", () => {
    const list = [card("a"), card("b", "s"), card("c"), card("d", "s"), card("e", "t")];
    expect(ids(gathered(list))).toBe("a b d c e");
    expect(flowOf(list, (w) => w).map((i) => [i.area, ids(i.cards)])).toEqual([
      [null, "a"],
      ["s", "b d"],
      [null, "c"],
      ["t", "e"],
    ]);
    // A hidden one says nothing about where the rest are.
    expect(ids(gathered([card("h", "s", true), card("a"), card("b", "s")]))).toBe("a h b");
    expect(ids(gathered([card("h", "s", true), card("a")]))).toBe("h a");
  });

  it("leaves a list that's in order as it is", () => {
    const list = [card("a"), card("b", "s"), card("c", "s"), card("d")];
    expect(gathered(list)).toEqual(list);
    expect(gathered([])).toEqual([]);
  });

  it("goes with its last card, and once however often it's listed", () => {
    const areas = [{ id: "s" }, { id: "t" }, { id: "s" }];
    expect(areasUsed(areas, [card("a", "s", true)])).toEqual([{ id: "s" }]);
    expect(areasUsed(areas, [card("a")])).toBeUndefined();
    expect(areasUsed(null, [card("a", "s")])).toBeUndefined();
  });

  it("has a card that joins it beside its others on a phone, not coming up to where the card was", () => {
    const phone = ["m", "x", "a", "b", "y"].map((widget) => ({ widget }));
    const list = joinedOnPhone(phone, new Set(["m"]), new Set(["a", "b"]))!;
    expect(list.map((r) => r.widget).join("")).toBe("xabmy");
    // A phone that has none of them keeps its order, and one with no order has none.
    expect(joinedOnPhone(phone, new Set(["m"]), new Set(["z"]))).toEqual(phone);
    expect(joinedOnPhone(undefined, new Set(["m"]), new Set(["a"]))).toBeUndefined();
  });

  it("makes an id a row can hold, without a secure page's help", () => {
    expect(newAreaId()).toMatch(/^s-[0-9a-f]{8}$/);
    expect(newAreaId()).not.toBe(newAreaId());
  });
});
