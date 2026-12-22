import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import WorldClocksWidget from "./WorldClocksWidget";

// The world clocks card's seconds (#1225): it counts them unless its own
// switch is off, like the clock and header cards.

const AT = "2026-07-08T20:41:58Z";
const items = [{ label: "Berlin", timeZone: "Europe/Berlin" }];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(AT));
});
afterEach(() => vi.useRealTimers());

describe("WorldClocksWidget", () => {
  it("counts the seconds", () => {
    render(<WorldClocksWidget title="World clocks" items={items} initialNow={AT} />);
    screen.getByText("10:41:58 PM");
    act(() => vi.advanceTimersByTime(1000));
    screen.getByText("10:41:59 PM");
  });

  it("without them, is the hour and the minute, and turns over with the minute", () => {
    render(<WorldClocksWidget title="World clocks" items={items} initialNow={AT} seconds={false} />);
    screen.getByText("10:41 PM");
    act(() => vi.advanceTimersByTime(3000));
    screen.getByText("10:42 PM");
  });
});
