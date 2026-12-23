import { describe, it, expect } from "vitest";
import { buttonClasses } from "./buttons";

// The review of #819: call sites gave the recipe's standalone button 44px on
// a phone each with a min-height of their own.
describe("the button recipe", () => {
  const classes = (s: string) => s.split(" ");
  it("makes a standalone button 44px tall on a phone when asked, by its padding, and leaves it be from md up", () => {
    const tall = classes(buttonClasses("ghost", "md", { tall: true }));
    expect(tall).toEqual(expect.arrayContaining(["py-[max(0.75rem,calc(var(--spacing)*3))]", "md:py-2", "text-sm"]));
    expect(tall.some((c) => c.includes("min-h"))).toBe(false);
    // Not asked, as every other button is.
    expect(classes(buttonClasses("ghost"))).toEqual(expect.arrayContaining(["py-2"]));
    expect(classes(buttonClasses("ghost"))).not.toContain("py-[max(0.75rem,calc(var(--spacing)*3))]");
    // The small one is 44px on a phone already. Neither goes under it in a
    // compact page (#1297): the padding has a floor, in a unit density leaves be.
    expect(classes(buttonClasses("ghost", "sm"))).toEqual(expect.arrayContaining(["py-[max(0.875rem,calc(var(--spacing)*3.5))]", "md:py-1.5"]));
  });
});
