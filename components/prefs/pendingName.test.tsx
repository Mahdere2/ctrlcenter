import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PrefsProvider, type DefaultTheme } from "@/components/PrefsProvider";
import { useAccountMark } from "@/components/site-bar/Unsaved";
import { keepPendingName, nameWaits, readPendingName } from "@/lib/pending-name";

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));
const { default: ProfileCard } = await import("@/components/account/ProfileCard");

describe("a display name still to reach the account (#1052)", () => {
  beforeEach(() => localStorage.clear());
  it("is kept by account, with the name it replaced, until it's put away", () => {
    expect(readPendingName("sam")).toBeNull();
    keepPendingName("sam", { name: "Sam P", from: "Sam" });
    expect(readPendingName("sam")).toEqual({ name: "Sam P", from: "Sam" });
    expect(readPendingName("ana")).toBeNull();
    keepPendingName("sam", null);
    expect(readPendingName("sam")).toBeNull();
  });
  it("waits only for an account still called what it replaced", () => {
    expect(nameWaits("sam", "Sam")).toBe(false);
    keepPendingName("sam", { name: "Sam P ", from: "Sam" });
    expect(nameWaits("sam", "Sam")).toBe(true);
    // It got there, its page closed before the answer came; or it was
    // changed again since, on another device.
    expect(nameWaits("sam", "Sam P")).toBe(false);
    expect(nameWaits("sam", "Samuel")).toBe(false);
  });
  it("is nothing where what's stored isn't one", () => {
    localStorage.setItem("ctrlcenter:pending-name:sam", '{"name":1}');
    expect(readPendingName("sam")).toBeNull();
    localStorage.setItem("ctrlcenter:pending-name:sam", "{");
    expect(readPendingName("sam")).toBeNull();
  });
});

// The review of #1102: the avatar said "Not saved yet" for a name the account
// had, its page closed before the answer came; and nothing for one that
// failed once My account was left.
describe("the avatar's mark for a display name", () => {
  const THEME: DefaultTheme = { mode: "dark", design: "glass", scene: "aurora", font: "jakarta", accentFrom: "#a5f3fc", accentTo: "#4ade80" };
  function Mark() {
    return <p data-testid="mark">{useAccountMark()?.note ?? ""}</p>;
  }
  const page = (name: string, open: boolean) => (
    <PrefsProvider defaults={{ timezone: "UTC", latitude: 0, longitude: 0, units: "metric" }} weatherEnabled={false} defaultTheme={THEME} account={{ id: "sam", name }}>
      <Mark />
      {open && <ProfileCard id="sam" name={name} />}
    </PrefsProvider>
  );
  const mark = () => screen.getByTestId("mark").textContent;
  beforeEach(() => {
    localStorage.clear();
    // jsdom has no matchMedia; the look asks it for the device's mode.
    window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("isn't there for a name the account has already", () => {
    keepPendingName("sam", { name: "Sam P", from: "Sam" });
    const { unmount } = render(page("Sam P", false));
    expect(mark()).toBe("");
    unmount();
    render(page("Sam", false));
    expect(mark()).toBe("Not saved yet");
  });

  it("comes when the send fails after My account was left, not while it's on its way", async () => {
    const user = userEvent.setup();
    let fail: () => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => (url === "/api/account" ? new Promise((_, no) => (fail = () => no(new TypeError("Failed to fetch")))) : Promise.resolve(Response.json({ ok: true }))))
    );
    const { rerender } = render(page("Sam", true));
    await user.type(screen.getByRole("textbox", { name: /^Display name/ }), " P");
    await waitFor(() => expect(readPendingName("sam")).not.toBeNull(), { timeout: 2000 });
    rerender(page("Sam", false));
    expect(mark()).toBe("");
    fail();
    await waitFor(() => expect(mark()).toBe("Not saved yet"));
  });
});
