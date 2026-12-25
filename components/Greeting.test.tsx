import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { PrefsProvider, type DefaultTheme } from "./PrefsProvider";
import Greeting from "./Greeting";

// A signed-in page has the server draw it again for a board changed on
// another device (#1110), through the router.
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

// Whose name the greeting says.
const DEFAULTS = { timezone: "UTC", latitude: 0, longitude: 0, units: "metric" as const };
const THEME: DefaultTheme = { mode: "dark", design: "glass", scene: "aurora", font: "jakarta", accentFrom: "#a5f3fc", accentTo: "#4ade80" };
const greet = (account: { id: string; name: string } | null) =>
  render(
    <PrefsProvider defaults={DEFAULTS} weatherEnabled={false} defaultTheme={THEME} account={account}>
      <Greeting initialGreeting="Good morning" />
    </PrefsProvider>
  );

beforeEach(() => {
  localStorage.clear();
  // jsdom has no matchMedia; the look asks it for the device's mode.
  window.matchMedia = ((query: string) =>
    ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;
  localStorage.setItem("ctrlcenter:prefs", JSON.stringify({ greetingName: "Kitchen" }));
});

describe("Greeting", () => {
  it("names a visitor by this browser's greeting name", async () => {
    greet(null);
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toMatch(/, Kitchen!$/);
  });

  it("names an account by its display name", async () => {
    greet({ id: "tess", name: "Tess" });
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toMatch(/, Tess!$/);
  });

  // #1029: Tess, with no display name, was greeted as the kitchen browser.
  it("greets an account without a display name with no name, not this browser's", async () => {
    greet({ id: "tess", name: "" });
    const heading = await screen.findByRole("heading", { level: 1 });
    await new Promise((r) => setTimeout(r, 20));
    expect(heading.textContent).not.toMatch(/Kitchen/);
    expect(heading.textContent).toMatch(/^Good \w+!$/);
  });
});
