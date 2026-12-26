import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { feedId } from "./feed-id";

it("gives an address one id, which a guess at it can't be checked against (#1237)", () => {
  const address = "http://freshrss.lan/i/?a=rss&token=12345";
  expect(feedId(address)).toBe(feedId(address));
  expect(feedId(address)).not.toBe(feedId(`${address}6`));
  expect(feedId(address)).toMatch(/^[\w-]{16}$/);
  expect(createHash("sha256").update(address).digest("base64url")).not.toContain(feedId(address));
});
