import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { RETURN_MS, WALL_KEY } from "@/lib/kiosk";

// #819: once a family member had left the wall screen, nothing brought it
// back but the address retyped with ?kiosk.
const pins = vi.hoisted(() => ({ favorites: [] as string[] }));
vi.mock("./PrefsProvider", () => ({
  useFavorites: () => ({ favorites: pins.favorites, loaded: true }),
  useMyDashboard: () => ({ hiddenApps: new Set<string>() }),
}));
const { default: WallScreen } = await import("./WallScreen");
const { EditModeProvider } = await import("./EditMode");

let assigned: string[];
beforeEach(() => {
  vi.useFakeTimers();
  assigned = [];
  vi.stubGlobal("location", { ...window.location, assign: (to: string) => assigned.push(to) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.removeItem(WALL_KEY);
  pins.favorites = [];
});

describe("the way back to the wall screen (#819)", () => {
  it("is offered on the board this browser showed as its wall screen, and nowhere else", () => {
    localStorage.setItem(WALL_KEY, "/b/kitchen");
    const other = render(<WallScreen here="/" offered={[]} signedOut />);
    expect(screen.queryByRole("region", { name: "Wall screen" })).toBeNull();
    other.unmount();
    render(<WallScreen here="/b/kitchen" offered={[]} signedOut />);
    expect(screen.getByRole("link", { name: "Back to the wall screen" }).getAttribute("href")).toBe("/b/kitchen?kiosk");
    expect(screen.queryByText(/pin them/)).toBeNull();
  });

  it("goes back by itself after a while untouched, waiting again at a touch", () => {
    localStorage.setItem(WALL_KEY, "/b/kitchen");
    render(<WallScreen here="/b/kitchen" offered={[]} signedOut />);
    act(() => void vi.advanceTimersByTime(RETURN_MS - 1000));
    fireEvent.pointerDown(window);
    act(() => void vi.advanceTimersByTime(RETURN_MS - 1000));
    expect(assigned).toEqual([]);
    act(() => void vi.advanceTimersByTime(1000));
    expect(assigned).toEqual(["/b/kitchen?kiosk"]);
  });

  it("goes back by itself only where nobody is signed in", () => {
    localStorage.setItem(WALL_KEY, "/b/kitchen");
    render(<WallScreen here="/b/kitchen" offered={[]} signedOut={false} />);
    expect(screen.getByRole("link", { name: "Back to the wall screen" })).toBeTruthy();
    expect(screen.queryByText(/minutes untouched/)).toBeNull();
    act(() => void vi.advanceTimersByTime(3 * RETURN_MS));
    expect(assigned).toEqual([]);
  });

  it("doesn't take the board away while it's being edited", () => {
    localStorage.setItem(WALL_KEY, "/b/kitchen");
    render(
      <EditModeProvider isAdmin initialEditing>
        <WallScreen here="/b/kitchen" offered={[]} signedOut />
      </EditModeProvider>
    );
    act(() => void vi.advanceTimersByTime(3 * RETURN_MS));
    expect(assigned).toEqual([]);
  });

  it("is forgotten when asked, and says how to have apps on the wall where none are pinned", () => {
    localStorage.setItem(WALL_KEY, "/b/kitchen");
    render(<WallScreen here="/b/kitchen" offered={["plex", "immich"]} signedOut />);
    expect(screen.getByText(/pin them on this screen/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Forget the wall screen" }));
    expect(screen.queryByRole("region", { name: "Wall screen" })).toBeNull();
    expect(localStorage.getItem(WALL_KEY)).toBeNull();
    act(() => void vi.advanceTimersByTime(2 * RETURN_MS));
    expect(assigned).toEqual([]);
  });

  // The review of #819: it said nothing on a tablet with another board's
  // apps pinned and none of this one's, whose wall screen showed none.
  it("says how to pin by what this board's wall screen offers, not by any pin", () => {
    localStorage.setItem(WALL_KEY, "/b/kitchen");
    pins.favorites = ["grafana"];
    const other = render(<WallScreen here="/b/kitchen" offered={["plex", "immich"]} signedOut />);
    expect(screen.getByText(/pin them on this screen/)).toBeTruthy();
    other.unmount();
    pins.favorites = ["grafana", "immich"];
    render(<WallScreen here="/b/kitchen" offered={["plex", "immich"]} signedOut />);
    expect(screen.queryByText(/pin them on this screen/)).toBeNull();
  });
});
