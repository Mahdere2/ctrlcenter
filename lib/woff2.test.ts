import fs from "node:fs";
import { brotliCompressSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { readWoff2 } from "./woff2";

// What the reader asks of zlib, beside what it gets.
const unpacked = vi.hoisted(() => ({ caps: [] as (number | undefined)[] }));
vi.mock("node:zlib", async (original) => {
  const zlib = await original<typeof import("node:zlib")>();
  const brotliDecompress = (data: Buffer, options: { maxOutputLength?: number }, done: (error: Error | null, result: Buffer) => void) => {
    unpacked.caps.push(options.maxOutputLength);
    zlib.brotliDecompress(data, options, done);
  };
  return { ...zlib, default: { ...zlib, brotliDecompress }, brotliDecompress };
});

// Real fonts, from the packages the bundled ones are built from.
const file = (path: string) => new Uint8Array(fs.readFileSync(`node_modules/${path}`));
const variable = () => file("@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2");
const plain = () => file("@fontsource/poppins/files/poppins-latin-700-normal.woff2");

const refusal = async (data: Uint8Array) => {
  const read = await readWoff2(data);
  return read.ok ? "taken" : read.error;
};
const DAMAGED = /damaged or cut short/;

// A WOFF2 made by hand, of tables of a byte each unless said otherwise.
function made({ tags = [0, 1, 2, 3, 4, 13], lengths = {}, body, flavor = 0x00010000, reserved = 0, length, count }: { tags?: number[]; lengths?: Record<number, number[]>; body?: Buffer; flavor?: number; reserved?: number; length?: number; count?: number } = {}) {
  const directory = Buffer.from(tags.flatMap((t) => [t, ...(lengths[t] ?? [1])]));
  const packed = brotliCompressSync(body ?? Buffer.alloc(tags.length));
  const header = Buffer.alloc(48);
  header.write("wOF2", 0, "latin1");
  header.writeUInt32BE(flavor, 4);
  header.writeUInt16BE(count ?? tags.length, 12);
  header.writeUInt16BE(reserved, 14);
  header.writeUInt32BE(packed.length, 20);
  const out = Buffer.concat([header, directory, packed]);
  out.writeUInt32BE(length ?? out.length, 8);
  return new Uint8Array(out);
}

describe("readWoff2 (#825)", () => {
  it("reads a font's weights: a variable one's from its axes, another's as it says", async () => {
    expect(await readWoff2(variable())).toEqual({ ok: true, weight: 300, weightMax: 700 });
    expect(await readWoff2(plain())).toEqual({ ok: true, weight: 700 });
  });

  it("takes the smallest thing that has a font's tables", async () => {
    // cmap, head, hhea, hmtx, maxp and CFF, with no weight said: regular.
    expect(await readWoff2(made())).toEqual({ ok: true, weight: 400 });
  });

  it("says what a file is when it's another kind of font", async () => {
    const starting = (...bytes: number[]) => new Uint8Array([...bytes, ...new Array(60).fill(0)]);
    expect(await refusal(starting(0x77, 0x4f, 0x46, 0x46))).toMatch(/a WOFF font, the format before WOFF2/);
    expect(await refusal(starting(0, 1, 0, 0))).toMatch(/a TrueType font/);
    expect(await refusal(starting(0x4f, 0x54, 0x54, 0x4f))).toMatch(/an OpenType font/);
    expect(await refusal(made({ flavor: 0x74746366 }))).toMatch(/a collection of several fonts/);
  });

  it("refuses what isn't a font, whatever it's called", async () => {
    const text = (s: string) => new Uint8Array(Buffer.from(s));
    for (const bad of ["", "w", "wOF", "<svg onload=alert(1)>", "<!doctype html><script>1</script>"]) expect(await refusal(text(bad)), bad).toMatch(/isn't a WOFF2 font/);
    // The right first bytes, and nothing of a font after them.
    expect(await refusal(text("wOF2"))).toMatch(DAMAGED);
    expect(await refusal(text(`wOF2${"<script>alert(1)</script>".repeat(9)}`))).toMatch(DAMAGED);
    expect(await refusal(made({ flavor: 0x3c68746d }))).toMatch(/isn't a WOFF2 font/);
  });

  it("refuses a font cut short, or with something added to its end", async () => {
    const whole = variable();
    expect(await refusal(whole.slice(0, 1000))).toMatch(DAMAGED);
    expect(await refusal(whole.slice(0, -1))).toMatch(DAMAGED);
    const more = new Uint8Array(whole.length + 20);
    more.set(whole);
    expect(await refusal(more)).toMatch(DAMAGED);
    // Cut, with its header put right.
    const cut = whole.slice(0, 20_000);
    new DataView(cut.buffer).setUint32(8, cut.length);
    expect(await refusal(cut)).toMatch(DAMAGED);
  });

  it("takes the blocks its header says follow the font, and nothing it doesn't", async () => {
    const font = Buffer.from(made());
    const pad = (b: Buffer) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
    // With its header put right: what's added is still not the font's.
    const added = (extra: Buffer, header: (b: Buffer, at: number) => void = () => {}) => {
      const out = Buffer.concat([pad(font), extra]);
      out.writeUInt32BE(out.length, 8);
      header(out, pad(font).length);
      return new Uint8Array(out);
    };
    const script = Buffer.from("<script>alert(1)</script>");
    expect(await refusal(added(script))).toMatch(DAMAGED);
    expect(await refusal(added(Buffer.alloc(0)))).toBe("taken");
    // Its description, then its maker's own block.
    const says = (at: number) => (b: Buffer, from: number) => (b.writeUInt32BE(from, at), void b.writeUInt32BE(script.length, at + 4));
    expect(await refusal(added(script, says(28)))).toBe("taken");
    expect(await refusal(added(script, (b, at) => (says(40)(b, at), void 0)))).toBe("taken");
    // Not where it says, or past the end.
    expect(await refusal(added(script, (b, at) => says(28)(b, at - 4)))).toMatch(DAMAGED);
    expect(await refusal(added(script, (b, at) => (b.writeUInt32BE(at, 28), void b.writeUInt32BE(9999, 32))))).toMatch(DAMAGED);
  });

  it("refuses one without the tables a font needs, or with one twice", async () => {
    expect(await refusal(made({ tags: [0, 1, 2, 3, 4] }))).toMatch(DAMAGED);
    expect(await refusal(made({ tags: [1, 2, 3, 4, 13] }))).toMatch(DAMAGED);
    expect(await refusal(made({ tags: [0, 1, 2, 3, 4, 13, 13] }))).toMatch(DAMAGED);
    expect(await refusal(made({ tags: [], count: 0 }))).toMatch(DAMAGED);
    expect(await refusal(made({ count: 60_000 }))).toMatch(DAMAGED);
    expect(await refusal(made({ reserved: 1 }))).toMatch(DAMAGED);
  });

  it("never unpacks more than a font says it holds, or than a font would", async () => {
    // Ten megabytes in a few bytes, said to be six: it's stopped at six, not
    // unpacked whole and measured after.
    unpacked.caps.length = 0;
    expect(await refusal(made({ body: Buffer.alloc(10 * 1024 * 1024) }))).toMatch(DAMAGED);
    expect(unpacked.caps).toEqual([6]);
    // Fewer than it said.
    expect(await refusal(made({ body: Buffer.alloc(3) }))).toMatch(DAMAGED);
    // Said to be 256 MB: refused by the saying.
    expect(await refusal(made({ lengths: { 13: [0x81, 0x80, 0x80, 0x80, 0x00] } }))).toMatch(/too large once it's unpacked/);
    // Lengths that aren't numbers as the format writes them.
    expect(await refusal(made({ lengths: { 13: [0x80, 0x01] } }))).toMatch(DAMAGED);
    expect(await refusal(made({ lengths: { 13: [0xff, 0xff, 0xff, 0xff, 0xff] } }))).toMatch(DAMAGED);
  });

  it("answers for any damage, and never throws", async () => {
    const whole = plain();
    // Each byte of the header and the directory, and some of the rest.
    for (let i = 0; i < whole.length; i += i < 200 ? 1 : 97) {
      const hurt = whole.slice();
      hurt[i] ^= 0xff;
      const read = await readWoff2(hurt);
      if (read.ok) expect(read.weight, `byte ${i}`).toBeGreaterThanOrEqual(1);
      else expect(read.error, `byte ${i}`).toMatch(/\.$/);
    }
  });

  it("keeps a weight to what a stylesheet takes, however the font has it", async () => {
    // OS/2 has it at its fifth byte, after the five tables of a byte each.
    const os2 = (weight: number) => {
      const body = Buffer.alloc(6 + 5);
      body.writeUInt16BE(weight, 9);
      return made({ tags: [0, 1, 2, 3, 4, 6, 13], lengths: { 6: [6] }, body: Buffer.concat([body, Buffer.alloc(1)]) });
    };
    expect(await readWoff2(os2(650))).toEqual({ ok: true, weight: 650 });
    expect(await readWoff2(os2(65_535))).toEqual({ ok: true, weight: 1000 });
    expect(await readWoff2(os2(0))).toEqual({ ok: true, weight: 400 });
  });
});
