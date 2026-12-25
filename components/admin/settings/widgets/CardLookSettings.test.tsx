import { useState } from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { newInstance, type WidgetInstance } from "@/lib/schema";
import type { WidgetType } from "@/lib/layout";
import CardLookSettings, { lookSummary, type HeadingOnBoard } from "./CardLookSettings";

// A card's own look (#831), wherever it's edited.
function setup(type: WidgetType, patch: object = {}, board?: { hidden: boolean }) {
  let latest = { ...newInstance(type, "x"), ...patch } as WidgetInstance;
  const setHidden = vi.fn();
  function Harness() {
    const [w, setW] = useState(latest);
    const [hidden, hide] = useState(board?.hidden ?? false);
    const heading: HeadingOnBoard | undefined = board && {
      hidden,
      setHidden: (h) => {
        setHidden(h);
        hide(h);
      },
    };
    return (
      <CardLookSettings
        w={w}
        heading={heading}
        onChange={(look) => {
          latest = { ...latest, look };
          setW(latest);
        }}
      />
    );
  }
  render(<Harness />);
  return { user: userEvent.setup(), stored: () => latest.look, setHidden };
}
const group = (name: string) => screen.getByRole("group", { name });
const choices = (name: string) => within(group(name)).getAllByRole("button").map((b) => b.textContent);
const chosen = (name: string) => within(group(name)).getAllByRole("button", { pressed: true }).map((b) => b.textContent);
const choose = (user: ReturnType<typeof userEvent.setup>, name: string, choice: string) =>
  user.click(within(group(name)).getByRole("button", { name: choice }));

describe("CardLookSettings", () => {
  it("starts as themed, keeps what's set, and as themed again leaves nothing behind", async () => {
    const { user, stored } = setup("clock");
    expect(["Fill", "Border", "Accent"].map(chosen)).toEqual([["As themed"], ["As themed"], ["As themed"]]);
    await choose(user, "Fill", "None");
    await choose(user, "Border", "None");
    await choose(user, "Accent", "Sky");
    expect(stored()).toEqual({ fill: "none", border: "none", accent: "sky" });
    await choose(user, "Fill", "As themed");
    expect(stored()).toEqual({ border: "none", accent: "sky" });
    await choose(user, "Border", "As themed");
    await choose(user, "Accent", "As themed");
    expect(stored()).toBeUndefined();
  });

  it("gives the whole look back at once, with the keyboard kept in place", async () => {
    const { user, stored } = setup("apps", { look: { fill: "none", border: "none", accent: "sky", title: "large" } });
    await user.click(screen.getByRole("button", { name: "Set all as themed" }));
    expect(stored()).toBeUndefined();
    expect(["Fill", "Border", "Accent", "Heading"].map(chosen)).toEqual([["As themed"], ["As themed"], ["As themed"], ["As themed"]]);
    expect(screen.queryByRole("button", { name: "Set all as themed" })).toBeNull();
    expect(document.activeElement).toBe(within(group("Heading")).getByRole("button", { name: "As themed" }));
  });

  it("says a large heading is written as it was typed", async () => {
    const { user } = setup("apps");
    expect(screen.queryByText(/not in capitals/)).toBeNull();
    await choose(user, "Heading", "Large");
    expect(screen.getByText("Large is written as you typed it, not in capitals.")).toBeTruthy();
  });

  it("offers a card only what it can wear", () => {
    setup("greeting");
    expect(screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"))).toEqual(["Accent"]);
    expect(screen.getByText(/A board that shows its name there has none/)).toBeTruthy();
  });

  it("has no heading's size for a card without a heading", () => {
    setup("notes", { title: "" }, { hidden: false });
    expect(screen.queryByRole("group", { name: "Heading" })).toBeNull();
    expect(screen.getByText(/This card shows no heading to color/)).toBeTruthy();
  });

  it("offers Hidden only where it's edited on a board, which keeps it rather than the look", async () => {
    const { user, stored, setHidden } = setup("apps", { look: { title: "large" } }, { hidden: false });
    expect(choices("Heading")).toEqual(["As themed", "Small", "Large", "Hidden"]);
    expect(chosen("Heading")).toEqual(["Large"]);
    await choose(user, "Heading", "Hidden");
    expect(setHidden).toHaveBeenLastCalledWith(true);
    expect(chosen("Heading")).toEqual(["Hidden"]);
    expect(screen.getByText(/Hidden on this board only/)).toBeTruthy();
    expect(stored()).toEqual({ title: "large" });
    // Already hidden: nothing to do again.
    await choose(user, "Heading", "Hidden");
    expect(setHidden).toHaveBeenCalledTimes(1);
    // A size shows it.
    await choose(user, "Heading", "Small");
    expect(setHidden).toHaveBeenLastCalledWith(false);
    expect(stored()).toEqual({ title: "small" });
  });

  it("says nothing of hiding a heading off a board", () => {
    setup("apps");
    expect(choices("Heading")).toEqual(["As themed", "Small", "Large"]);
  });

  it("sums the look up for the tab it's behind", () => {
    expect(lookSummary(newInstance("clock", "c"))).toBe("As themed");
    expect(lookSummary({ ...newInstance("clock", "c"), look: { fill: "none", border: "none", accent: "sky", title: "large" } })).toBe("No fill, no border, sky");
    expect(lookSummary({ ...newInstance("apps", "a"), look: { fill: "solid", title: "large" } })).toBe("Solid fill, large heading");
    // Nothing the greeting can wear.
    expect(lookSummary({ ...newInstance("greeting", "g"), look: { fill: "none" } })).toBe("As themed");
    // Hidden on this board, which was said nowhere outside the tab.
    expect(lookSummary({ ...newInstance("apps", "a"), look: { accent: "amber", title: "large" } }, true)).toBe("Amber, no heading");
  });
});
