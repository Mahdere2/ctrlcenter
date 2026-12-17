import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import MediaShelf from "./MediaShelf";
import type { MediaCard } from "@/lib/media";

// A row of the Media page (#840), as its try-out found it.
vi.mock("@/components/PrefsProvider", () => ({ useViewerZone: () => ({ timezone: "America/New_York", zoneTag: "" }) }));

const NOW = Date.parse("2026-06-15T16:00:00Z");
const DAY = 86_400_000;
const card = (over: Partial<MediaCard>): MediaCard => ({ key: over.name ?? "k", kind: "movie", name: "Arrival", year: 2016, detail: "", at: NOW, poster: null, ...over });
const lines = (name: string) => [...screen.getByRole("heading", { name }).closest("article")!.querySelectorAll("p")].map((p) => p.textContent);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("a card's date", () => {
  it("says the year of something added in another", () => {
    render(<MediaShelf title="Recently added" kind="added" empty="" cards={[card({ name: "Old", at: NOW - 400 * DAY }), card({ name: "Recent", at: NOW - 20 * DAY })]} />);
    expect(lines("Old")).toContain("Added May 11, 2025");
    expect(lines("Recent")).toContain("Added May 26");
  });
  it("takes a date added in the future as today", () => {
    render(<MediaShelf title="Recently added" kind="added" empty="" cards={[card({ name: "Ahead", at: NOW + 5 * DAY })]} />);
    expect(lines("Ahead")).toContain("Added today");
  });
  it("leaves the line out for an episode with no air date", () => {
    render(<MediaShelf title="This week on TV" kind="airs" empty="" cards={[card({ name: "Silo", kind: "episode", detail: "S02E05", at: null })]} />);
    expect(lines("Silo")).toEqual(["S02E05"]);
  });
  it("gives a film's day as the date it is, and every way it comes out that day", () => {
    // Tomorrow's date, which an instant would put on today's evening in
    // New York.
    const tomorrow = Date.parse("2026-06-16T00:00:00Z");
    render(<MediaShelf title="Coming soon" kind="out" empty="" cards={[card({ name: "Opens", at: tomorrow, allDay: true, release: ["Cinemas", "Digital"] })]} />);
    expect(lines("Opens")).toContain("In cinemas and digital · Tomorrow");
  });
});
