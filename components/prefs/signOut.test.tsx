import { describe, it, expect, vi, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useAccountSync } from "./useAccountSync";
import { signOut } from "@/lib/sign-out";
import { pageIsLeaving } from "@/lib/account-prefs-client";

// A review of the try-out's fixes: a merge or a conflict in the send that
// sign-out waits on asked for a load, at once on a page out of sight, while
// /api/logout was out; the provider's sign-out (#504) was lost, and the page
// could come back signed in.
const show = vi.fn();
const redraw = vi.fn();
describe("signing out", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete window.__ccAccountPrefs;
    localStorage.clear();
    document.documentElement.style.visibility = "";
  });

  it("sends what's waiting, and goes on to the provider's sign-out without the page loading again under it", async () => {
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const reload = vi.fn();
    const location = { ...window.location, reload, href: "/account" };
    vi.stubGlobal("location", location);
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push(`${init?.method ?? "GET"} ${url}`);
        if (url === "/api/logout") return Response.json({ ok: true, redirect: "https://id.example/logout" });
        return Response.json({ ok: true, conflicts: {}, merged: { "ctrlcenter:favorites": '["plex","mealie"]' }, changed: {} });
      })
    );
    localStorage.setItem("ctrlcenter:favorites", '["plex"]');
    localStorage.setItem("ctrlcenter:account", "sam");
    window.__ccAccountPrefs = { id: "sam", values: { "ctrlcenter:favorites": '["plex"]' }, state: "ok" };
    const { result } = renderHook(() => useAccountSync("sam", show, redraw));
    localStorage.setItem("ctrlcenter:favorites", '["plex","jellyfin"]');
    act(() => result.current.changed());
    await act(() => signOut());
    expect(calls).toEqual(["PATCH /api/account/prefs", "POST /api/logout"]);
    expect(reload).not.toHaveBeenCalled();
    // Nor is anything of the account's shown: this browser's copy is being
    // put away.
    expect(show).not.toHaveBeenCalled();
    expect(redraw).not.toHaveBeenCalled();
    expect(location.href).toBe("https://id.example/logout");
    // Brought back from the browser's cache by Back, the page lets go, and
    // loads again at once rather than show the account signed out of (#1109).
    expect(pageIsLeaving()).toBe(true);
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: false }));
    expect(pageIsLeaving()).toBe(true);
    expect(reload).not.toHaveBeenCalled();
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    expect(pageIsLeaving()).toBe(false);
    expect(reload).toHaveBeenCalled();
  });
});
