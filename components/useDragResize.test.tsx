import { describe, it, expect, vi } from "vitest";
import { act, render, fireEvent, screen } from "@testing-library/react";
import { useDragResize } from "./useDragResize";
import { UndoGestureContext } from "./useUndoHistory";

// Drag-to-resize (#312): how a drag ends, and that it always does (#400).
function Resizer() {
  const { frameRef, previewRef, drag, widthHandle } = useDragResize({
    span: 8,
    height: undefined,
    onSpan: () => {},
    onHeight: () => {},
  });
  return (
    <div>
      <div ref={frameRef}>
        <div ref={previewRef} />
        <span data-testid="handle" {...widthHandle} />
        {drag && <span data-testid="dragging" />}
      </div>
    </div>
  );
}

function setup() {
  const gesture = { begin: vi.fn(), end: vi.fn(), group: vi.fn() };
  const view = render(
    <UndoGestureContext.Provider value={gesture}>
      <Resizer />
    </UndoGestureContext.Provider>
  );
  const handle = screen.getByTestId("handle");
  fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
  expect(gesture.begin).toHaveBeenCalledOnce();
  expect(screen.queryByTestId("dragging")).not.toBeNull();
  return { ...view, gesture, handle };
}

describe("useDragResize", () => {
  it("ends the drag, and its undo gesture, on release", () => {
    const { gesture, handle } = setup();
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(gesture.end).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("dragging")).toBeNull();
  });

  it("ends the drag when the handle loses the pointer capture (#400)", () => {
    const { gesture, handle } = setup();
    fireEvent(handle, new Event("lostpointercapture"));
    expect(gesture.end).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("dragging")).toBeNull();
    // The release that may still follow doesn't end it twice.
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(gesture.end).toHaveBeenCalledOnce();
  });

  // #1211: Escape ended nothing, and the new size was kept.
  it("puts the size back on Escape, and ends the drag", () => {
    const onHeight = vi.fn();
    function Tall() {
      const { frameRef, previewRef, heightHandle } = useDragResize({ span: 8, height: 200, onSpan: () => {}, onHeight });
      return (
        <div>
          <div ref={frameRef}>
            <div ref={previewRef} />
            <span data-testid="edge" {...heightHandle} />
          </div>
        </div>
      );
    }
    render(<Tall />);
    const edge = screen.getByTestId("edge");
    fireEvent.pointerDown(edge, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(edge, { pointerId: 1, clientX: 0, clientY: 100 });
    expect(onHeight).toHaveBeenLastCalledWith(300);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onHeight).toHaveBeenLastCalledWith(200);
    onHeight.mockClear();
    fireEvent.pointerMove(edge, { pointerId: 1, clientX: 0, clientY: 160 });
    expect(onHeight).not.toHaveBeenCalled();
  });

  // Growing a card moves the ones after it: the level it settled at was
  // drawn with nothing there any more.
  it("lets go of a level height once the card it was level with has moved", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
    const onHeight = vi.fn();
    const box = (top: number, height: number, left: number) => () => ({ top, bottom: top + height, height, left, right: left + 100, width: 100 }) as DOMRect;
    function Beside() {
      const { frameRef, previewRef, heightHandle, drag } = useDragResize({ span: 8, height: 200, onSpan: () => {}, onHeight });
      return (
        <div>
          <div ref={frameRef} data-widget-id="a">
            <div ref={previewRef} />
            <span data-testid="edge" {...heightHandle} />
            {drag?.levelAt !== undefined && <span data-testid="level" />}
          </div>
          <div data-widget-id="b" data-testid="b" />
        </div>
      );
    }
    render(<Beside />);
    const edge = screen.getByTestId("edge");
    const b = screen.getByTestId("b");
    edge.parentElement!.getBoundingClientRect = box(0, 200, 0);
    b.getBoundingClientRect = box(100, 253, 200);
    fireEvent.pointerDown(edge, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(edge, { pointerId: 1, clientX: 0, clientY: 152 });
    expect(onHeight).toHaveBeenLastCalledWith(353);
    expect(screen.queryByTestId("level")).not.toBeNull();
    b.getBoundingClientRect = box(385, 253, 200);
    act(() => vi.advanceTimersToNextFrame());
    act(() => vi.advanceTimersToNextFrame());
    act(() => vi.advanceTimersToNextFrame());
    expect(onHeight).toHaveBeenLastCalledWith(360);
    expect(screen.queryByTestId("level")).toBeNull();
    vi.useRealTimers();
  });

  it("ends the drag when the handle unmounts mid-drag (#400)", () => {
    const { gesture, unmount } = setup();
    unmount();
    expect(gesture.end).toHaveBeenCalledOnce();
  });
});
