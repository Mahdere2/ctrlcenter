// What's in an uploaded font (#825), read from the file itself: whether it's
// a WOFF2 with one font in it, and the weights it's drawn in, which the
// @font-face rule must name (lib/uploaded-fonts.ts). Server-only.
//
// This says no to what isn't a font, whatever it's called, and to one that
// says of itself what isn't so. It's no judge of the outlines: each browser
// checks a font again before it draws with it, and the upload form has the
// admin's own try the file first.
//
// The format: https://www.w3.org/TR/WOFF2/. A header, a directory of the
// font's tables, then every table in one Brotli stream, in the directory's
// order.
import { promisify } from "node:util";
import { brotliDecompress } from "node:zlib";

const unpack = promisify(brotliDecompress);

// The tags the directory writes as a number, by that number.
const TAGS = (
  "cmap head hhea hmtx maxp name OS/2 post cvt_ fpgm glyf loca prep CFF_ VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH " +
  "CBDT CBLC COLR CPAL SVG_ sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill"
)
  .split(" ")
  .map((t) => t.replace("_", " "));

// The most its tables may come to, unpacked. A 2 MB file of a real font is a
// few times that; one that says more is refused before any of it is unpacked,
// and one that turns out to hold more than it said, as it's unpacked.
const MAX_UNPACKED = 32 * 1024 * 1024;

const NOT_A_FONT = "That file isn't a WOFF2 font, whatever its name says.";
const DAMAGED = "That font is damaged or cut short. Get the file again, or try another.";

export type FontFacts = { weight: number; weightMax?: number };
export type FontRead = ({ ok: true } & FontFacts) | { ok: false; error: string };

// What a file that isn't a WOFF2 is, where its first bytes say so.
function whatElse(sig: string): string {
  const kind =
    sig === "wOFF" ? "a WOFF font, the format before WOFF2" : sig === "OTTO" ? "an OpenType font (.otf)" : sig === "\0\x01\0\0" || sig === "true" ? "a TrueType font (.ttf)" : null;
  return kind ? `That file is ${kind}. CtrlCenter takes WOFF2 (.woff2) alone, which any font can be converted to.` : NOT_A_FONT;
}

const no = (error: string): FontRead => ({ ok: false, error });
const weightOf = (n: number) => Math.min(1000, Math.max(1, Math.round(n)));

export async function readWoff2(data: Uint8Array): Promise<FontRead> {
  const file = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const sig = file.toString("latin1", 0, 4);
  if (sig !== "wOF2") return no(whatElse(sig));
  if (file.length < 48 || file.readUInt32BE(8) !== file.length) return no(DAMAGED);
  const flavor = file.toString("latin1", 4, 8);
  if (flavor === "ttcf") return no("That file is a collection of several fonts. Upload one with a single font in it.");
  if (flavor !== "\0\x01\0\0" && flavor !== "OTTO") return no(NOT_A_FONT);
  const count = file.readUInt16BE(12);
  const packed = file.readUInt32BE(20);
  if (count === 0 || file.readUInt16BE(14) !== 0) return no(DAMAGED);

  // The directory: each table's tag and how long it is in the stream.
  let at = 48;
  let broken = false;
  // A number in up to five bytes, seven bits in each, with no leading zeros.
  const base128 = (): number => {
    let n = 0;
    for (let i = 0; i < 5; i++) {
      if (at >= file.length) break;
      const byte = file[at++];
      if (i === 0 && byte === 0x80) break;
      n = n * 128 + (byte & 0x7f);
      if (n > 0xffffffff) break;
      if (!(byte & 0x80)) return n;
    }
    broken = true;
    return 0;
  };
  const tables = new Map<string, { from: number; length: number }>();
  let total = 0;
  for (let i = 0; i < count && !broken; i++) {
    if (at >= file.length) return no(DAMAGED);
    const flags = file[at++];
    let tag = TAGS[flags & 0x3f];
    if (!tag) {
      if (at + 4 > file.length) return no(DAMAGED);
      tag = file.toString("latin1", at, at + 4);
      at += 4;
    }
    const version = flags >> 6;
    let length = base128();
    // glyf and loca are rewritten unless they say 3; any other table is as
    // it was unless it says something else.
    const rewritten = tag === "glyf" || tag === "loca" ? version !== 3 : version !== 0;
    if (rewritten) length = base128();
    if (tables.has(tag)) return no(DAMAGED);
    tables.set(tag, { from: total, length });
    total += length;
  }
  if (broken || packed === 0 || at + packed > file.length) return no(DAMAGED);
  // Then only what the header says follows, each part at the next four
  // bytes: the font's own description, and its maker's block.
  let end = at + packed;
  for (const part of [28, 40]) {
    const length = file.readUInt32BE(part === 28 ? 32 : 44);
    if (length === 0) continue;
    if (file.readUInt32BE(part) !== Math.ceil(end / 4) * 4) return no(DAMAGED);
    end = Math.ceil(end / 4) * 4 + length;
  }
  if (file.length < end || file.length > Math.ceil(end / 4) * 4) return no(DAMAGED);
  if (total > MAX_UNPACKED) return no("That font is too large once it's unpacked. Use a smaller one.");
  const has = (...tags: string[]) => tags.every((t) => tables.has(t));
  if (!has("cmap", "head", "hhea", "hmtx", "maxp") || !(has("glyf", "loca") || has("CFF ") || has("CFF2"))) return no(DAMAGED);

  let stream: Buffer;
  try {
    stream = await unpack(file.subarray(at, at + packed), { maxOutputLength: total });
  } catch {
    return no(DAMAGED);
  }
  if (stream.length !== total) return no(DAMAGED);
  const table = (tag: string): Buffer | null => {
    const t = tables.get(tag);
    return t ? stream.subarray(t.from, t.from + t.length) : null;
  };

  // A variable font's weights, from its axes; else the one it says it is.
  const fvar = table("fvar");
  if (fvar && fvar.length >= 16) {
    const first = fvar.readUInt16BE(4);
    const axes = fvar.readUInt16BE(8);
    const size = fvar.readUInt16BE(10);
    for (let i = 0; i < axes && size >= 20 && first + (i + 1) * size <= fvar.length; i++) {
      const axis = first + i * size;
      if (fvar.toString("latin1", axis, axis + 4) !== "wght") continue;
      const min = weightOf(fvar.readInt32BE(axis + 4) / 65536);
      const max = weightOf(fvar.readInt32BE(axis + 12) / 65536);
      return max > min ? { ok: true, weight: min, weightMax: max } : { ok: true, weight: min };
    }
  }
  const os2 = table("OS/2");
  const said = os2 && os2.length >= 6 ? os2.readUInt16BE(4) : 0;
  return { ok: true, weight: said ? weightOf(said) : 400 };
}
