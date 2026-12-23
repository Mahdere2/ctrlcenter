import { describe, it, expect, vi } from "vitest";
import { act, render, renderHook } from "@testing-library/react";
import { DragGhost } from "./DragGhost";
import { usePointerReorder } from "./usePointerReorder";

// #880: dragging a card down the page with a mouse selected the text of
// every card it passed, and left it selected after the drop.
describe("a mouse drag", () => {
  it("selects no text while it's on, and lets text be selected after", () => {
    // jsdom has no matchMedia, which the drop asks.
    window.matchMedia = ((query: string) =>
      ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;
    const grid = document.createElement("div");
    const card = document.createElement("div");
    card.setAttribute("data-widget-id", "a");
    card.textContent = "A card's words";
    grid.append(card);
    document.body.append(grid);
    const { result } = renderHook(() => usePointerReorder({ enabled: true, gridRef: { current: grid }, onMove: () => {} }));

    // The press has begun selecting the card's words.
    window.getSelection()?.selectAllChildren(card);
    act(() =>
      result.current.begin(
        { button: 0, pointerId: 1, pointerType: "mouse", clientX: 10, clientY: 10, target: card, currentTarget: card } as unknown as React.PointerEvent<HTMLElement>,
        "a",
        0
      )
    );
    // From the press on, no selection can start, before the drag is on.
    const early = new Event("selectstart", { cancelable: true });
    card.dispatchEvent(early);
    expect(early.defaultPrevented).toBe(true);
    act(() => {
      window.dispatchEvent(Object.assign(new MouseEvent("pointermove", { clientX: 10, clientY: 80 }), { pointerId: 1 }));
    });
    expect(document.body.style.getPropertyValue("user-select")).toBe("none");
    expect(window.getSelection()?.toString()).toBe("");

    act(() => {
      window.dispatchEvent(Object.assign(new MouseEvent("pointerup", { clientX: 10, clientY: 80 }), { pointerId: 1 }));
    });
    expect(document.body.style.getPropertyValue("user-select")).toBe("");
    const after = new Event("selectstart", { cancelable: true });
    card.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
    grid.remove();
  });
});

// #828: one column on a wide screen, with the tray beside it.
describe("a drag in the editor's picture of a phone", () => {
  const box = (el: HTMLElement, x: number, y: number, w: number, h: number) => {
    el.getBoundingClientRect = () => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y, toJSON() {} }) as DOMRect;
    return el;
  };
  const drag = (from: number | null, to: { x: number; y: number }, oneColumn = true) => {
    // A wide screen.
    window.matchMedia = ((query: string) =>
      ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;
    const grid = box(document.createElement("div"), 300, 0, 340, 300);
    const cards = ["a", "b", "c"].map((id, i) => {
      // The second has space on its left, so it's narrower than the column.
      const el = box(document.createElement("div"), i === 1 ? 316 : 300, i * 100, i === 1 ? 324 : 340, 90);
      el.setAttribute("data-widget-id", id);
      grid.append(el);
      return el;
    });
    const tray = box(document.createElement("div"), 720, 0, 320, 100);
    const chip = box(document.createElement("div"), 740, 50, 200, 40);
    tray.append(chip);
    document.body.append(grid, tray);
    const { result } = renderHook(() => usePointerReorder({ enabled: true, gridRef: { current: grid }, trayRef: { current: tray }, oneColumn, onMove: () => {} }));
    const el = from === null ? chip : cards[from];
    const start = from === null ? { x: 750, y: 60 } : { x: 310, y: from * 100 + 10 };
    act(() =>
      result.current.begin(
        { button: 0, pointerId: 1, pointerType: "mouse", clientX: start.x, clientY: start.y, target: el, currentTarget: el } as unknown as React.PointerEvent<HTMLElement>,
        from === null ? "tray" : "abc"[from],
        from
      )
    );
    const go = (type: string) => act(() => void window.dispatchEvent(Object.assign(new MouseEvent(type, { clientX: to.x, clientY: to.y }), { pointerId: 1 })));
    // The first makes it a drag, the next says where to.
    go("pointermove");
    go("pointermove");
    const at = result.current.drag?.to;
    go("pointerup");
    grid.remove();
    tray.remove();
    return at;
  };

  it("goes above or below a card with space at its side, not left or right of it", () => {
    // Right of the middle of the second card, near its top.
    expect(drag(2, { x: 600, y: 105 })).toBe(1);
    expect(drag(2, { x: 600, y: 105 }, false)).toBe(2);
  });

  it("leaves a card in the tray until it's by the column", () => {
    expect(drag(null, { x: 1200, y: 60 })).toBeNull();
    expect(drag(null, { x: 700, y: 60 })).toBeNull();
    expect(drag(null, { x: 620, y: 10 })).toBe(0);
  });

  it("looks as it does there", () => {
    const at = { id: "a", kind: "card" as const, home: null, area: null, from: 0, to: 0, overTray: false, x: 0, y: 0, grabX: 0, grabY: 0, width: 340, height: 90 };
    render(<DragGhost drag={at} phoneView label="A" node={<p>Its words</p>} />);
    expect(document.querySelector("[data-phone-view] p")?.textContent).toBe("Its words");
  });

  // Held at an edge, the page scrolls: the browser mustn't take it back as
  // the card's slot leaves the page above (#1320).
  it("turns the browser's scroll anchoring off while it lasts", () => {
    const grid = document.createElement("div");
    const card = document.createElement("div");
    grid.append(card);
    document.body.append(grid);
    const { result } = renderHook(() => usePointerReorder({ enabled: true, gridRef: { current: grid }, onMove: () => {} }));
    const anchor = () => document.documentElement.style.getPropertyValue("overflow-anchor");
    const press = () => act(() => result.current.begin({ button: 0, pointerId: 1, pointerType: "mouse", clientX: 10, clientY: 10, target: card, currentTarget: card } as unknown as React.PointerEvent<HTMLElement>, "a", 0));
    const send = (type: string, y: number) => act(() => void window.dispatchEvent(Object.assign(new MouseEvent(type, { clientX: 10, clientY: y }), { pointerId: 1 })));
    press();
    expect(anchor()).toBe("");
    send("pointermove", 80);
    expect(anchor()).toBe("none");
    send("pointerup", 80);
    expect(anchor()).toBe("");
    // Escape too.
    press();
    send("pointermove", 80);
    act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })));
    expect(anchor()).toBe("");
    grid.remove();
  });

  // Moved again too soon after the last look at where it would land, then
  // held still: the slot stayed where it was, and the card landed elsewhere.
  it("catches its slot up with a quick move that stops", async () => {
    window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;
    const grid = box(document.createElement("div"), 0, 0, 340, 300);
    const cards = ["a", "b", "c"].map((id, i) => {
      const el = box(document.createElement("div"), 0, i * 100, 340, 90);
      el.setAttribute("data-widget-id", id);
      grid.append(el);
      return el;
    });
    document.body.append(grid);
    const { result } = renderHook(() => usePointerReorder({ enabled: true, gridRef: { current: grid }, onMove: () => {} }));
    act(() => result.current.begin({ button: 0, pointerId: 1, pointerType: "mouse", clientX: 10, clientY: 10, target: cards[0], currentTarget: cards[0] } as unknown as React.PointerEvent<HTMLElement>, "a", 0));
    const move = (y: number) => window.dispatchEvent(Object.assign(new MouseEvent("pointermove", { clientX: 10, clientY: y }), { pointerId: 1 }));
    act(() => {
      move(40);
      move(50);
      move(280);
    });
    expect(result.current.drag?.to).toBe(0);
    await vi.waitFor(() => expect(result.current.drag?.to).toBe(2));
    act(() => void window.dispatchEvent(Object.assign(new MouseEvent("pointerup", { clientX: 10, clientY: 280 }), { pointerId: 1 })));
    grid.remove();
  });
});

// #829: a board with a section between two cards, in one column: a, then the
// section with b and c, then d.
describe("a drag on a board with a section", () => {
  const box = (el: HTMLElement, y: number, h: number, id?: string) => {
    el.getBoundingClientRect = () => ({ left: 0, top: y, right: 400, bottom: y + h, width: 400, height: h, x: 0, y, toJSON() {} }) as DOMRect;
    if (id) el.setAttribute("data-widget-id", id);
    return el;
  };
  const drag = (id: string, to: number, { keepArea = false, alone = false, wide = false, tray = false } = {}) => {
    window.matchMedia = ((query: string) => ({ matches: wide, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;
    const div = () => document.createElement("div");
    const grid = box(div(), 0, 600);
    // On a wide screen the board is wider than a card.
    if (wide) grid.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1200, bottom: 600, width: 1200, height: 600, x: 0, y: 0, toJSON() {} }) as DOMRect;
    const cards: Record<string, HTMLElement> = { a: box(div(), 0, 90, "a"), b: box(div(), 160, 90, "b"), c: box(div(), 260, 90, "c"), d: box(div(), 400, 90, "d") };
    const frame = box(div(), 100, 270);
    frame.setAttribute("data-area-id", "s");
    const inner = box(div(), 160, alone ? 90 : 190);
    inner.setAttribute("data-area-grid", "");
    inner.append(cards.b, ...(alone ? [] : [cards.c]));
    frame.append(inner);
    grid.append(cards.a, frame, cards.d);
    document.body.append(grid);
    const moved: unknown[] = [];
    const { result } = renderHook(() =>
      usePointerReorder({ enabled: true, gridRef: { current: grid }, areaAttr: "data-area-id", keepArea, onMove: (...args) => moved.push(args), onMoveArea: (...args) => moved.push(args), onPlace: (...args) => moved.push(args) })
    );
    const el = id === "s" ? frame : cards[id];
    const y = el.getBoundingClientRect().top + 10;
    const press = { button: 0, pointerId: 1, pointerType: "mouse", clientX: 10, clientY: y, target: el, currentTarget: el } as unknown as React.PointerEvent<HTMLElement>;
    const home = id === "b" || id === "c" ? "s" : null;
    act(() => result.current.begin(press, id, tray ? null : id === "s" ? 1 : ["a", "b", "c", "d"].indexOf(id), el, id === "s" ? { kind: "area" } : { home }));
    const go = (type: string) => act(() => void window.dispatchEvent(Object.assign(new MouseEvent(type, { clientX: 10, clientY: to }), { pointerId: 1 })));
    go("pointermove");
    go("pointermove");
    go("pointerup");
    grid.remove();
    return moved[0] ?? null;
  };

  it("takes a card into the section it's held over, at that place", () => {
    expect(drag("a", 170)).toEqual(["a", 0, 0, "s"]);
    expect(drag("a", 345)).toEqual(["a", 0, 2, "s"]);
    expect(drag("d", 260)).toEqual(["d", 3, 2, "s"]);
  });

  it("goes before or after it by its title and its foot", () => {
    expect(drag("d", 110)).toEqual(["d", 3, 1, null]);
    expect(drag("a", 366)).toEqual(["a", 0, 2, null]);
  });

  it("takes a card out of it, and moves one within it", () => {
    expect(drag("b", 480)).toEqual(["b", 1, 3, null]);
    expect(drag("b", 20)).toEqual(["b", 1, 0, null]);
    expect(drag("b", 340)).toEqual(["b", 1, 2, "s"]);
    // Just past its edge is still in it, for one that's from it.
    expect(drag("c", 145)).toEqual(["c", 2, 1, "s"]);
    // Its only card too.
    expect(drag("b", 480, { alone: true })).toEqual(["b", 1, 2, null]);
  });

  it("keeps a card where it's from when it's told to", () => {
    expect(drag("b", 480, { keepArea: true })).toEqual(["b", 1, 2, "s"]);
    expect(drag("a", 300, { keepArea: true })).toEqual(["a", 0, 2, null]);
  });

  // The phone's view: b, all of a section the phone left out, comes from the
  // tray, and the preview gives the section its place.
  it("takes a card's own section along with it from the tray", () => {
    expect(drag("b", 20, { keepArea: true, alone: true, tray: true })).toEqual(["b", 0, null]);
    expect(drag("b", 480, { keepArea: true, alone: true, tray: true })).toEqual(["b", 2, null]);
    expect(drag("b", 110, { keepArea: true, alone: true, tray: true })).toEqual(["b", 1, null]);
  });

  it("moves the section as one, never into another", () => {
    expect(drag("s", 480)).toEqual(["s", 1, 2]);
    expect(drag("s", 10)).toEqual(["s", 1, 0]);
    expect(drag("s", 200)).toBeNull();
    // On a wide screen, over or under a card rather than beside it.
    expect(drag("s", 480, { wide: true })).toEqual(["s", 1, 2]);
    expect(drag("s", 10, { wide: true })).toEqual(["s", 1, 0]);
  });
});

// #829: a board with a section between two cards, in one column: a, then the
// section with b and c, then d.
describe("a drag on a board with a section", () => {
  const box = (el: HTMLElement, y: number, h: number, id?: string) => {
    el.getBoundingClientRect = () => ({ left: 0, top: y, right: 400, bottom: y + h, width: 400, height: h, x: 0, y, toJSON() {} }) as DOMRect;
    if (id) el.setAttribute("data-widget-id", id);
    return el;
  };
  const drag = (id: string, to: number, { keepArea = false, alone = false, wide = false, tray = false } = {}) => {
    window.matchMedia = ((query: string) => ({ matches: wide, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;
    const div = () => document.createElement("div");
    const grid = box(div(), 0, 600);
    // On a wide screen the board is wider than a card.
    if (wide) grid.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1200, bottom: 600, width: 1200, height: 600, x: 0, y: 0, toJSON() {} }) as DOMRect;
    const cards: Record<string, HTMLElement> = { a: box(div(), 0, 90, "a"), b: box(div(), 160, 90, "b"), c: box(div(), 260, 90, "c"), d: box(div(), 400, 90, "d") };
    const frame = box(div(), 100, 270);
    frame.setAttribute("data-area-id", "s");
    const inner = box(div(), 160, alone ? 90 : 190);
    inner.setAttribute("data-area-grid", "");
    inner.append(cards.b, ...(alone ? [] : [cards.c]));
    frame.append(inner);
    grid.append(cards.a, frame, cards.d);
    document.body.append(grid);
    const moved: unknown[] = [];
    const { result } = renderHook(() =>
      usePointerReorder({ enabled: true, gridRef: { current: grid }, areaAttr: "data-area-id", keepArea, onMove: (...args) => moved.push(args), onMoveArea: (...args) => moved.push(args), onPlace: (...args) => moved.push(args) })
    );
    const el = id === "s" ? frame : cards[id];
    const y = el.getBoundingClientRect().top + 10;
    const press = { button: 0, pointerId: 1, pointerType: "mouse", clientX: 10, clientY: y, target: el, currentTarget: el } as unknown as React.PointerEvent<HTMLElement>;
    const home = id === "b" || id === "c" ? "s" : null;
    act(() => result.current.begin(press, id, tray ? null : id === "s" ? 1 : ["a", "b", "c", "d"].indexOf(id), el, id === "s" ? { kind: "area" } : { home }));
    const go = (type: string) => act(() => void window.dispatchEvent(Object.assign(new MouseEvent(type, { clientX: 10, clientY: to }), { pointerId: 1 })));
    go("pointermove");
    go("pointermove");
    go("pointerup");
    grid.remove();
    return moved[0] ?? null;
  };

  it("takes a card into the section it's held over, at that place", () => {
    expect(drag("a", 170)).toEqual(["a", 0, 0, "s"]);
    expect(drag("a", 345)).toEqual(["a", 0, 2, "s"]);
    expect(drag("d", 260)).toEqual(["d", 3, 2, "s"]);
  });

  it("goes before or after it by its title and its foot", () => {
    expect(drag("d", 110)).toEqual(["d", 3, 1, null]);
    expect(drag("a", 366)).toEqual(["a", 0, 2, null]);
  });

  it("takes a card out of it, and moves one within it", () => {
    expect(drag("b", 480)).toEqual(["b", 1, 3, null]);
    expect(drag("b", 20)).toEqual(["b", 1, 0, null]);
    expect(drag("b", 340)).toEqual(["b", 1, 2, "s"]);
    // Just past its edge is still in it, for one that's from it.
    expect(drag("c", 145)).toEqual(["c", 2, 1, "s"]);
    // Its only card too.
    expect(drag("b", 480, { alone: true })).toEqual(["b", 1, 2, null]);
  });

  it("keeps a card where it's from when it's told to", () => {
    expect(drag("b", 480, { keepArea: true })).toEqual(["b", 1, 2, "s"]);
    expect(drag("a", 300, { keepArea: true })).toEqual(["a", 0, 2, null]);
  });

  // The phone's view: b, all of a section the phone left out, comes from the
  // tray, and the preview gives the section its place.
  it("takes a card's own section along with it from the tray", () => {
    expect(drag("b", 20, { keepArea: true, alone: true, tray: true })).toEqual(["b", 0, null]);
    expect(drag("b", 480, { keepArea: true, alone: true, tray: true })).toEqual(["b", 2, null]);
    expect(drag("b", 110, { keepArea: true, alone: true, tray: true })).toEqual(["b", 1, null]);
  });

  it("moves the section as one, never into another", () => {
    expect(drag("s", 480)).toEqual(["s", 1, 2]);
    expect(drag("s", 10)).toEqual(["s", 1, 0]);
    expect(drag("s", 200)).toBeNull();
    // On a wide screen, over or under a card rather than beside it.
    expect(drag("s", 480, { wide: true })).toEqual(["s", 1, 2]);
    expect(drag("s", 10, { wide: true })).toEqual(["s", 1, 0]);
  });
});
