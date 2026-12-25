import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { Slider } from "./Slider";

// The stylesheet fills the track as far as `--at` says (#1330).
it("says how far along it is, for its track", () => {
  const at = () => screen.getByRole("slider").style.getPropertyValue("--at");
  const { rerender } = render(<Slider aria-label="Blur" min={0} max={40} value={10} onChange={() => {}} />);
  expect(at()).toBe("0.25");
  rerender(<Slider aria-label="Blur" min={0} max={40} value={0} onChange={() => {}} />);
  expect(at()).toBe("0");
  rerender(<Slider aria-label="Blur" min={0} max={40} value={40} onChange={() => {}} />);
  expect(at()).toBe("1");
});
