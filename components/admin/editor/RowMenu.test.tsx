import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import RowMenu from "./RowMenu";

it("reaches a choice that's full, says why, and does nothing when it's picked (#1241)", () => {
  const pick = vi.fn();
  render(<RowMenu label="Add" actions={[{ label: "RSS feed", hint: "All 8 are in use.", disabled: true, onSelect: pick }, { label: "Up", disabled: true, onSelect: pick }, { label: "Note", hint: "Words.", onSelect: pick }]} />);
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  const full = screen.getByRole("menuitem", { name: /All 8 are in use/ });
  expect(document.activeElement).toBe(full);
  expect(full.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(full);
  expect(pick).not.toHaveBeenCalled();
  // One with nothing to say is passed over, as before.
  fireEvent.keyDown(full, { key: "ArrowDown" });
  expect(document.activeElement?.textContent).toContain("Note");
});
