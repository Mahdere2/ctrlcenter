import { describe, it, expect } from "vitest";
import { buttonClasses } from "./buttons";

// The review of #819: call sites gave the recipe's standalone button 44px on
// a phone each with a min-height of their own. It has it by itself, as the
// small one does (#1309), and on any touch screen (#1340).
describe("the button recipe", () => {
  const classes = (...of: Parameters<typeof buttonClasses>) => buttonClasses(...of).split(" ");
  it("makes a button 44px tall for a finger, by its padding, and leaves it be from md up with a mouse", () => {
    // What a label's own line leaves of 44px, so neither small text nor a
    // compact page (#1297), whose units are closer, takes one under it.
    expect(classes("ghost")).toEqual(expect.arrayContaining(["py-[max(calc(1.375rem-0.5lh-1px),calc(var(--spacing)*3-1px))]", "md:not-pointer-coarse:py-2", "text-sm"]));
    expect(classes("ghost", "sm")).toEqual(expect.arrayContaining(["py-[max(calc(1.375rem-0.5lh-1px),calc(var(--spacing)*3.5-1px))]", "md:not-pointer-coarse:py-1.5", "text-xs"]));
    for (const size of ["md", "sm"] as const) expect(classes("primary", size).some((c) => c.includes("min-h"))).toBe(false);
    // The admin's Upload, Rename and Delete were 30px on a tablet (#1340).
    for (const size of ["md", "sm"] as const) expect(classes("ghost", size).filter((c) => /^md:p/.test(c))).toEqual([]);
  });
});
