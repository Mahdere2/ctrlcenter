import { describe, expect, it } from "vitest";
import { arrangementOf, keepOver, mergeArrangements, type Arrangement } from "./layout-merge";
import type { LayoutSectionRow, PhoneRow, WidgetType } from "./layout";
import type { Area } from "./areas";

// Two editors of one board (#1314).
const CARDS = ["a", "b", "c", "d", "e"].map((id) => ({ id, type: "notes" as WidgetType }));
// "a b c" as rows, each half the board; `-d` one that's hidden, and `s/a` one
// in a section.
const rows = (order: string, extra: Record<string, Partial<LayoutSectionRow>> = {}) =>
  order.split(" ").map((word) => {
    const [area, id] = word.includes("/") ? word.split("/") : [undefined, word];
    const widget = id.replace("-", "");
    return { widget, span: 12, hidden: id.startsWith("-"), ...(area ? { area } : {}), ...extra[widget] };
  });
const board = (order: string, extra?: Record<string, Partial<LayoutSectionRow>>, more: { phone?: PhoneRow[]; areas?: Area[] } = {}): Arrangement =>
  arrangementOf({ sections: rows(order, extra), ...more }, CARDS);
const order = (l: Arrangement | null) => l?.sections.map((w) => `${w.area ? `${w.area}/` : ""}${w.hidden ? "-" : ""}${w.id}`).join(" ");
const S: Area = { id: "s", title: "Films" };

describe("mergeArrangements", () => {
  const was = board("a b c -d -e");

  it("has both changes when they're to different cards", () => {
    const both = mergeArrangements(was, board("a b c -d -e", { a: { span: 24 } }), board("a b c -d -e", { b: { height: 200 } }))!;
    expect(both.sections.map((w) => [w.id, w.span, w.height])).toEqual([["a", 24, undefined], ["b", 12, 200], ["c", 12, undefined], ["d", 12, undefined], ["e", 12, undefined]]);
  });

  it("has one's order and the other's sizes, whichever of them moved a card", () => {
    const [moved, sized] = [board("c a b -d -e"), board("a b c -d -e", { a: { span: 24 } })];
    for (const both of [mergeArrangements(was, moved, sized), mergeArrangements(was, sized, moved)]) {
      expect(order(both)).toBe("c a b -d -e");
      expect(both!.sections.find((w) => w.id === "a")!.span).toBe(24);
    }
  });

  it("is what's stored where only the other changed it, and mine where neither else did", () => {
    const now = board("b a c -d -e");
    expect(mergeArrangements(was, was, now)).toEqual(now);
    expect(mergeArrangements(was, now, was)).toEqual(now);
    expect(mergeArrangements(was, now, now)).toEqual(now);
  });

  it("can't say when both moved cards, or changed the same one", () => {
    expect(mergeArrangements(was, board("b a c -d -e"), board("a c b -d -e"))).toBeNull();
    expect(mergeArrangements(was, board("a b c -d -e", { a: { span: 24 } }), board("a b c -d -e", { a: { span: 6 } }))).toBeNull();
    expect(mergeArrangements(was, board("a b c -d -e", { a: { span: 24 } }), board("a b c -d -e", { a: { height: 200 } }))).toBeNull();
  });

  it("puts a card new to the board after the one it follows there, though the other moved some", () => {
    const [moved, added] = [board("c a b -d -e"), board("a d b c -e")];
    for (const both of [mergeArrangements(was, moved, added), mergeArrangements(was, added, moved)]) expect(order(both)).toBe("c a d b -e");
    // One each.
    expect(order(mergeArrangements(was, board("a d b c -e"), board("a b c e -d")))).toBe("a d b c e");
    // The same one, in two places.
    expect(mergeArrangements(was, board("d a b c -e"), board("a d b c -e"))).toBeNull();
    // One moved as well as one put there.
    expect(mergeArrangements(was, board("c a b -d -e"), board("b a d c -e"))).toBeNull();
  });

  it("asks nothing over the order of cards that aren't on the board, or over one taken off it", () => {
    const moved = board("c a b -d -e");
    // The tray in another order there.
    const tray = board("a b c -e -d");
    for (const both of [mergeArrangements(was, moved, tray), mergeArrangements(was, tray, moved)]) expect(order(both)?.split(" ").slice(0, 3)).toEqual(["c", "a", "b"]);
    // Taken off the board, and into the tray's place.
    const off = board("a c -b -d -e");
    for (const both of [mergeArrangements(was, moved, off), mergeArrangements(was, off, moved)]) expect(order(both)).toBe("c a -b -d -e");
    // One taken off, and moved by the other: it was wanted somewhere.
    expect(order(mergeArrangements(was, board("b a c -d -e"), off))).toBe("-b a c -d -e");
    // Put in a section while it's off the board, as a phone can show it there.
    expect(mergeArrangements(was, moved, board("a b c s/-d -e", {}, { areas: [S] }))).toBeNull();
    // One moved as well.
    expect(mergeArrangements(was, moved, board("c a -b -d -e"))!.sections.find((w) => w.id === "b")!.hidden).toBe(true);
    expect(mergeArrangements(was, board("b a c -d -e"), board("c a -b -d -e"))).toBeNull();
  });

  it("keeps a phone's own arrangement and the wide screen's apart", () => {
    const phone: PhoneRow[] = [{ widget: "b" }, { widget: "a" }, { widget: "c" }];
    const both = mergeArrangements(was, { ...was, phone }, board("c b a -d -e"))!;
    expect([order(both), both.phone]).toEqual(["c b a -d -e", phone]);
    const other: PhoneRow[] = [{ widget: "c" }, { widget: "a" }, { widget: "b" }];
    expect(mergeArrangements(was, { ...was, phone }, { ...was, phone: other })).toBeNull();
    // Gone in one, as it was in the other.
    expect(mergeArrangements({ ...was, phone }, was, { ...was, phone })!.phone).toBeUndefined();
  });

  it("has a section made, named or taken apart in one, and a size set in the other", () => {
    const inS = board("s/a s/b c -d -e", {}, { areas: [S] });
    const sized = (l: Arrangement) => ({ ...l, sections: l.sections.map((w) => (w.id === "c" ? { ...w, span: 24 } : w)) });
    const made = mergeArrangements(was, sized(was), inS)!;
    expect([order(made), made.areas, made.sections[2].span]).toEqual(["s/a s/b c -d -e", [S], 24]);
    const named = { ...inS, areas: [{ ...S, title: "Cinema" }] };
    expect(mergeArrangements(inS, sized(inS), named)!.areas).toEqual(named.areas);
    const apart = mergeArrangements(inS, was, sized(inS))!;
    expect([order(apart), apart.areas]).toEqual(["a b c -d -e", undefined]);
  });

  it("can't say when a section one changed is gone in the other, or a card went into it", () => {
    const inS = board("s/a s/b c -d -e", {}, { areas: [S] });
    expect(mergeArrangements(inS, was, { ...inS, areas: [{ ...S, title: "Cinema" }] })).toBeNull();
    expect(mergeArrangements(inS, was, board("s/a s/b s/c -d -e", {}, { areas: [S] }))).toBeNull();
    // Put on the board, and into it.
    expect(mergeArrangements(inS, was, board("s/a s/b s/d c -e", {}, { areas: [S] }))).toBeNull();
    // Into a section while the other moves cards about.
    expect(mergeArrangements(inS, board("c s/a s/b -d -e", {}, { areas: [S] }), board("s/a s/b s/c -d -e", {}, { areas: [S] }))).toBeNull();
    expect(order(mergeArrangements(inS, board("c s/a s/b -d -e", {}, { areas: [S] }), board("s/a s/b s/d c -e", {}, { areas: [S] })))).toBe("c s/a s/b s/d -e");
  });

  it("isn't troubled by a card added to the site, or deleted, since", () => {
    // Only the cards there are now: "a" is gone, and "e" is new.
    const cards = CARDS.slice(1);
    const sent = arrangementOf({ sections: rows("a b c -d", { a: { span: 24 }, b: { span: 24 } }) }, cards);
    const loaded = arrangementOf({ sections: rows("a b c -d") }, cards);
    const both = mergeArrangements(loaded, sent, arrangementOf({ sections: rows("c b -d") }, cards))!;
    expect(order(both)).toBe("c b -d -e");
    expect(both.sections[1].span).toBe(24);
  });
});

describe("keepOver", () => {
  it("is the wide screen's as they have it, and a phone's as stored where they didn't change it", () => {
    const [was, mine] = [board("a b c -d -e"), board("b a c -d -e")];
    const now = { ...board("c b a -d -e"), phone: [{ widget: "c" }] };
    const kept = keepOver(was, mine, now);
    expect([order(kept), kept.phone]).toEqual(["b a c -d -e", now.phone]);
    const both = keepOver(was, { ...was, phone: [{ widget: "b" }] }, now);
    expect([order(both), both.phone]).toEqual(["c b a -d -e", [{ widget: "b" }]]);
  });
});
