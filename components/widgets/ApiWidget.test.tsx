import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import ApiWidget from "./ApiWidget";

// A number card that has nothing to show (#1335).
describe("a number card that can't be read", () => {
  it("says what the error means, where it said only HTTP 404", () => {
    render(<ApiWidget title="Disk" result={{ view: null, error: "HTTP 404" }} />);
    expect(screen.getByText(/^HTTP 404 — nothing is at this address/)).toBeTruthy();
  });

  it("says a visitor's as it comes", () => {
    render(<ApiWidget title="Disk" result={{ view: null, error: "Unavailable" }} />);
    expect(screen.getByText("Unavailable")).toBeTruthy();
  });
});
