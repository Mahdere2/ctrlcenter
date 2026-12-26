import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { FOLDS_KEY, foldKey, setFold, useFolds } from "./areaFolds";

afterEach(() => {
  vi.restoreAllMocks();
  act(() => {
    localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
  });
});

const films = { id: "s", title: "Films" };
const later = { id: "t", title: "Later", collapsed: true };

describe("which sections are open on this device (#829)", () => {
  it("is as the board starts them, until someone folds or opens one here", () => {
    const { result } = renderHook(() => useFolds("home"));
    expect([films, later].map(result.current)).toEqual([true, false]);
    act(() => setFold(foldKey("home", "s"), false));
    act(() => setFold(foldKey("home", "t"), true));
    expect([films, later].map(result.current)).toEqual([false, true]);
    // Forgotten here, as the editor does when how it starts is changed.
    act(() => setFold(foldKey("home", "t"), null));
    expect([films, later].map(result.current)).toEqual([false, false]);
    act(() => setFold(foldKey("home", "t"), true));
    // The same section's id on another board is another's.
    expect(renderHook(() => useFolds("media")).result.current(films)).toBe(true);
    expect(JSON.parse(localStorage.getItem(FOLDS_KEY)!)).toEqual({ "home/s": false, "home/t": true });
  });

  it("follows another tab", () => {
    const { result } = renderHook(() => useFolds("home"));
    act(() => {
      localStorage.setItem(FOLDS_KEY, '{"home/s":false}');
      window.dispatchEvent(new StorageEvent("storage", { key: FOLDS_KEY }));
    });
    expect(result.current(films)).toBe(false);
  });

  it("works in a browser that keeps nothing, for as long as the page is open", () => {
    const { result } = renderHook(() => useFolds("home"));
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("no storage");
    });
    act(() => setFold("home/s", false));
    expect(result.current(films)).toBe(false);
    set.mockRestore();
    act(() => setFold("home/s", true));
    expect(result.current(films)).toBe(true);
  });

  it("keeps the newest when there are very many, and nothing it can't read", () => {
    localStorage.setItem(FOLDS_KEY, JSON.stringify(Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`b/${i}`, true]))));
    act(() => setFold("home/s", false));
    const kept = JSON.parse(localStorage.getItem(FOLDS_KEY)!);
    expect(Object.keys(kept)).toHaveLength(500);
    expect([kept["b/0"], kept["b/499"], kept["home/s"]]).toEqual([undefined, true, false]);
    for (const raw of ["[true]", "nonsense", '"x"', '{"home/s":"no"}']) {
      act(() => {
        localStorage.setItem(FOLDS_KEY, raw);
        window.dispatchEvent(new StorageEvent("storage", { key: FOLDS_KEY }));
      });
      expect(renderHook(() => useFolds("home")).result.current(films)).toBe(true);
    }
  });
});
