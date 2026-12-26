import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { RenameField } from "./InlineRename";

// The inline rename commits the trimmed value (#496), so its callers don't
// each have to, and Escape commits nothing.
describe("RenameField", () => {
  it("commits the trimmed value on Enter", () => {
    const onCommit = vi.fn();
    render(<RenameField initialValue="Media" onCommit={onCommit} onCancel={() => {}} label="Rename group" />);
    const input = screen.getByRole("textbox", { name: "Rename group" });
    fireEvent.change(input, { target: { value: "  Streaming  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onCommit).toHaveBeenCalledExactlyOnceWith("Streaming", true);
    // Left by a press or a Tab, it isn't for the caller to hand focus back.
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenLastCalledWith("Streaming", false);
  });

  // One of several lines started before the name, so typing went in front:
  // it's selected to type over, as Name and save has it (#1353).
  it("starts at the end of the name on one line, and with it selected on several", () => {
    for (const wraps of [false, true]) {
      const { unmount } = render(<RenameField initialValue="Deep water" onCommit={() => {}} onCancel={() => {}} label="Rename" wraps={wraps} />);
      const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Rename" });
      expect([field.tagName, field.selectionStart, field.selectionEnd]).toEqual([wraps ? "TEXTAREA" : "INPUT", wraps ? 0 : 10, 10]);
      unmount();
    }
  });

  it("commits nothing on Escape", () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    render(<RenameField initialValue="Media" onCommit={onCommit} onCancel={onCancel} label="Rename group" />);
    const input = screen.getByRole("textbox", { name: "Rename group" });
    fireEvent.keyDown(input, { key: "Escape" });
    fireEvent.blur(input);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onCommit).not.toHaveBeenCalled();
  });
});
