import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { PreviewCard } from "./PreviewCard";

afterEach(() => vi.useRealTimers());

// The preview greets as the home page does at this hour (#911), where it
// said "Good evening" at any hour.
describe("PreviewCard", () => {
  it("greets for the hour, as the home page does", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 14, 0, 30));
    render(<PreviewCard mode="dark" />);
    expect(await screen.findByText("Good night")).toBeTruthy();
  });

  // #824: the page is drawn at the reader's own text size where they have
  // one, so the card is given the theme's and drawn at that.
  it("is drawn at the theme's text size when given it, and at the page's otherwise", () => {
    const { rerender } = render(<PreviewCard mode="dark" />);
    const card = screen.getByLabelText("Preview of the dark theme");
    expect([card.classList.contains("type-scope"), card.style.getPropertyValue("--text-size")]).toEqual([false, ""]);
    rerender(<PreviewCard mode="dark" textSize="small" />);
    expect([card.classList.contains("type-scope"), card.style.getPropertyValue("--text-size")]).toEqual([true, "0.9"]);
    rerender(<PreviewCard mode="dark" textSize="standard" />);
    expect([card.classList.contains("type-scope"), card.style.getPropertyValue("--text-size")]).toEqual([true, "1"]);
  });

  // #824's try-out: at a theme's large text the app's name read "Media Ser…".
  it("shows the app's name whole", () => {
    render(<PreviewCard mode="dark" />);
    expect(screen.getByText("Movies").className).not.toMatch(/\btruncate\b/);
  });

  // #1371: it was in the accent, as only a bookmark group's name is.
  it("has its section's label in a card heading's gray", () => {
    render(<PreviewCard mode="dark" />);
    const label = screen.getByText(/^Applications$/i).closest("p")!;
    expect(label.className).toContain("text-ink-60");
    expect(label.outerHTML).not.toContain("accent-label");
  });

  it("says good morning in the morning", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 14, 9, 0));
    render(<PreviewCard mode="light" />);
    expect(await screen.findByText("Good morning")).toBeTruthy();
  });
});
