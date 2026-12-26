import { expect, it } from "vitest";
import { sameValue } from "./same-value";

it("goes by what's in a value, not the order its keys were set in", () => {
  expect(sameValue([{ height: 1, space: { top: 2, bottom: 3 } }], [{ space: { bottom: 3, top: 2 }, height: 1 }])).toBe(true);
  expect(sameValue({ a: 1, b: undefined }, { a: 1 })).toBe(true);
  expect(sameValue(undefined, null)).toBe(true);
  expect(sameValue(["a", "b"], ["b", "a"])).toBe(false);
  expect(sameValue(undefined, [])).toBe(false);
});
