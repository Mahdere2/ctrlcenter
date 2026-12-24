import { describe, expect, it } from "vitest";
import { unraidPartsNotRead } from "./unraid-health";

// #1138: what wasn't read.

const LINE = 34;

describe("Unraid's parts not read", () => {
  it("says what the key can't read, with what to give it", () => {
    const [one, ...rest] = unraidPartsNotRead({ unread: ["notifications"], refused: { notifications: "x", vms: "x" } });
    expect(rest).toEqual([]);
    expect(one).toEqual({
      says: "The API key can't read the notifications, so what's wrong there goes unseen: in Unraid, give it the Viewer role",
      line: "Key can't read notifications",
    });
  });

  it("says apart what didn't come back this time", () => {
    const parts = unraidPartsNotRead({ unread: ["disks:parity", "disks:data", "notifications", "parity"], refused: { parity: "x" } });
    expect(parts.map((p) => p.says)).toEqual([
      "The API key can't read the parity check's errors, so what's wrong there goes unseen: in Unraid, give it the Viewer role",
      "Unraid didn't send the notifications, the parity disks and the data disks this time, so what's wrong there goes unseen until it does",
    ]);
    expect(parts.map((p) => p.line)).toEqual(["Key can't read parity's errors", "3 parts not read"]);
  });

  it("leaves out what can't turn the card red: Docker, which may be off on purpose, and the page's own parts", () => {
    expect(unraidPartsNotRead({ unread: ["containers"], refused: { containers: "x" } })).toEqual([]);
    expect(unraidPartsNotRead({ refused: { vms: "x", system: "x" } })).toEqual([]);
    expect(unraidPartsNotRead({})).toEqual([]);
  });

  it("fits each part on a card's line", () => {
    for (const p of ["notifications", "parity", "disks:parity", "disks:data", "disks:cache"] as const) {
      const refused = p === "notifications" || p === "parity" ? { [p]: "x" } : undefined;
      for (const d of [{ unread: [p] }, { unread: [p], refused }])
        for (const { line } of unraidPartsNotRead(d)) {
          expect(line.length).toBeLessThanOrEqual(LINE);
          expect(line).not.toContain("…");
        }
    }
  });
});
