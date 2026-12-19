import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { LIVE_TILE_MS, useLiveTiles } from "./useLiveTiles";

// #1171: a board's tiles stayed as they were when it was opened.
describe("useLiveTiles", () => {
  let state: DocumentVisibilityState = "visible";
  beforeEach(() => {
    vi.useFakeTimers();
    state = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => state);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("draws the board again at the Monitor's pace while it's seen", () => {
    const refresh = vi.fn();
    renderHook(() => useLiveTiles(true, refresh));
    vi.advanceTimersByTime(LIVE_TILE_MS - 1);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("waits while the tab is hidden, and draws it at once on coming back", () => {
    const refresh = vi.fn();
    renderHook(() => useLiveTiles(true, refresh));
    state = "hidden";
    vi.advanceTimersByTime(LIVE_TILE_MS * 3);
    expect(refresh).not.toHaveBeenCalled();
    state = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("does nothing when it's off: no tiles, or the editor open", () => {
    const refresh = vi.fn();
    const { rerender, unmount } = renderHook(({ on }) => useLiveTiles(on, refresh), { initialProps: { on: false } });
    vi.advanceTimersByTime(LIVE_TILE_MS * 2);
    expect(refresh).not.toHaveBeenCalled();
    rerender({ on: true });
    unmount();
    vi.advanceTimersByTime(LIVE_TILE_MS * 2);
    expect(refresh).not.toHaveBeenCalled();
  });
});
