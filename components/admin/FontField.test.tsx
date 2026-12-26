import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FontField } from "./FontField";

// A font as an admin field (#823): the one chosen, and the picker under it.
describe("FontField", () => {
  it("shows the chosen font and opens the picker under it", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FontField label="Default font" value="lora" onChange={onChange} />);
    const field = screen.getByRole("button", { name: "Default font Lora" });
    expect(field.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("searchbox")).toBeNull();
    await user.click(field);
    expect(field.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(field.getAttribute("aria-controls")!)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lora" }).getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Fira Code" }));
    expect(onChange).toHaveBeenCalledWith("firacode");
    // Still open, to try the next one, until the field is pressed.
    expect(screen.getByRole("button", { name: "Fira Code" })).toBe(document.activeElement);
    await user.click(field);
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("offers the choice that is no font, when there is one", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FontField label="Heading font" value={undefined} onChange={onChange} none={{ name: "Same as the body font", hint: "Headings in the body font too" }} />);
    const field = screen.getByRole("button", { name: "Heading font Same as the body font" });
    await user.click(field);
    expect(screen.getByRole("button", { name: /^Same as the body font/ }).getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Playfair Display" }));
    expect(onChange).toHaveBeenLastCalledWith("playfair");
    await user.click(screen.getByRole("button", { name: /^Same as the body font/ }));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });

  it("says what a face made for headings lacks as the text, open or closed", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<FontField text label="Default font" value="righteous" onChange={() => {}} />);
    const note = /^Righteous is made for headings: it has one weight/;
    expect(screen.getAllByText(note)).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Default font Righteous" }));
    expect(screen.getAllByText(note)).toHaveLength(1);
    // Headings are what it's made for.
    rerender(<FontField label="Heading font" value="righteous" onChange={() => {}} />);
    expect(screen.queryByText(note)).toBeNull();
  });

  it("closes on Escape without choosing", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FontField label="Font" value="inter" onChange={onChange} />);
    const field = screen.getByRole("button", { name: "Font Inter" });
    await user.click(field);
    await user.keyboard("{Escape}");
    expect(field.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(field);
    expect(onChange).not.toHaveBeenCalled();
  });
});
