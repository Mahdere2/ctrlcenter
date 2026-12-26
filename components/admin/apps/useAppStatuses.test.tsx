import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLiveAppStatuses } from "./useAppStatuses";

// A check that never comes back, until it's given up on.
const never = (_url: string, init?: RequestInit) =>
  new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))));

describe("useLiveAppStatuses", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(never));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  // With a push check it asks every 15 seconds, sooner than it gave up on an
  // answer, so each asking put an end to the last with nothing said.
  it.each([[false], [true]])("says the checks can't be made when nothing answers (a push check: %s)", async (pushes) => {
    const { result } = renderHook(() => useLiveAppStatuses(true, pushes));
    expect(result.current.loaded).toBe(false);
    await act(() => vi.advanceTimersByTimeAsync(20_500));
    expect(result.current.loaded).toBe("failing");
  });
});
