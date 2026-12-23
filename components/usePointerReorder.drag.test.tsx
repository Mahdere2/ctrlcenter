import { describe, it, expect } from "vitest";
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
    const at = { id: "a", from: 0, to: 0, overTray: false, x: 0, y: 0, grabX: 0, grabY: 0, width: 340, height: 90 };
    render(<DragGhost drag={at} phoneView label="A" node={<p>Its words</p>} />);
    expect(document.querySelector("[data-phone-view] p")?.textContent).toBe("Its words");
  });
});
