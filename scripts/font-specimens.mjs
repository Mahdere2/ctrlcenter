#!/usr/bin/env node
// The font picker's specimens (#823): each font's name and a short sample,
// drawn in its own face as outlines, written to
// components/theme-builder/fontSpecimens.json.
//
// The picker shows every font in its own face. Set as text, that would have
// the browser fetch all of them the moment it opens, about a megabyte for
// thirty-six. Drawn once here, the picker fetches none: a face is downloaded
// when someone picks it, as it is for a page that uses it. The outlines are
// what a font draws, as in any picture of text; the fonts themselves ship
// whole, as their packages give them, each in the third-party notices.
//
// It also writes app/font-letters.css, the styles for the letters of Central
// European languages, Turkish and others, which each family keeps in a file
// of its own (#1266).
//
// And it checks what lib/fonts.ts says of each font against its files:
// whether its figures can share a width, whether it has small letters, how
// many weights it's drawn in, the letters it lacks, and the weights
// app/fonts.ts declares.
//
//   npm run fonts              write both files, and check
//   npm run fonts -- --check   only check, and say if either is stale
//
// Run it after adding a font or updating a font's package: lib/fonts.test.ts
// fails while the files are older than the fonts they come from.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..");
export const SPECIMENS = path.join(ROOT, "components", "theme-builder", "fontSpecimens.json");
export const MORE_LETTERS = path.join(ROOT, "app", "font-letters.css");

// What every tile shows under the name: two letters that tell faces apart,
// and the figures a dashboard is full of.
export const SAMPLE = "Ag 12:45";
// Units to the em. At a tile's 13 to 18px that's under a tenth of a pixel,
// and a third of the bytes of the fonts' own 1000 or 2048.
export const EM = 250;
// The weight the specimens are drawn in: regular, which every family has
// and most of a page is set in.
const WEIGHT = 400;
// A name wider than this many units is drawn on two lines, broken at the
// space that leaves the shorter widest line: one of 26 letters on one line
// was drawn at half the size of the rest to fit its tile. A tile is at
// least this wide inside (components/theme-builder/FontPicker.tsx).
const WIDEST = 9 * EM;

// Each font app/fonts.ts declares: its id, its files by weight, and the
// weight or range it says it covers.
export function declaredFonts() {
  const source = fs.readFileSync(path.join(ROOT, "app", "fonts.ts"), "utf8");
  const out = new Map();
  // The ones whose variable <html> gets.
  const onPage = new Set(source.match(/export const fontVariables = \[([\s\S]*?)\]/)?.[1].match(/\w+/g));
  for (const m of source.matchAll(/const (\w+) = localFont\(\{([\s\S]*?)\n\}\);/g)) {
    const [, id, body] = m;
    const variable = body.match(/variable: "--face-(\w+)"/)?.[1];
    const files = [...body.matchAll(/"\.\.\/(node_modules\/[^"]+\.woff2)"(?:, weight: "(\d+)")?/g)].map((f) => ({
      file: f[1],
      weight: f[2] ? Number(f[2]) : null,
    }));
    const range = body.match(/\n  weight: "([\d ]+)"/)?.[1] ?? null;
    out.set(id, { id, variable, files, range, preload: !/preload: false/.test(body), onPage: onPage.has(id) });
  }
  return out;
}

// A family's other Latin letters, in the file beside the one app/fonts.ts
// takes: null for a family that has none.
export function moreLettersFile(file) {
  const more = file.replace("-latin-", "-latin-ext-");
  return more !== file && fs.existsSync(path.join(ROOT, more)) ? more : null;
}

// The styles that add them. next/font can't: it stands its own stand-in for
// a face, a font on the device made to its size, right after the face in the
// variable, and that one has these letters, so a file named after it would
// never be asked for. Named before it, with the letters it's for, a file is
// downloaded only by a page that uses one of them, and the face draws the
// rest as ever.
export function moreLettersCss(declared = declaredFonts()) {
  const faces = [];
  const vars = [];
  for (const d of declared.values()) {
    const files = d.files.map((f) => ({ ...f, more: moreLettersFile(f.file) })).filter((f) => f.more);
    for (const f of files) {
      const pkg = f.more.split("/files/")[0];
      const range = JSON.parse(fs.readFileSync(path.join(ROOT, pkg, "unicode.json"), "utf8"))["latin-ext"];
      faces.push(
        `@font-face {\n  font-family: "${d.id} letters";\n  font-display: swap;\n  font-weight: ${f.weight ?? d.range};\n  src: url("../${f.more}") format("woff2");\n  unicode-range: ${range};\n}\n`
      );
    }
    vars.push(`  --font-${d.id}: ${files.length ? `"${d.id} letters", ` : ""}var(--face-${d.id});\n`);
  }
  return `/* Written by \`npm run fonts\` (scripts/font-specimens.mjs), which says why: the
   letters each font keeps in a second file, downloaded only by a page that
   uses one. */\n${faces.join("")}:root {\n${vars.join("")}}\n`;
}

// The file a font's specimen is drawn from: its only one, or the weight
// nearest regular.
export function specimenFile(declared) {
  return [...declared.files].sort((a, b) => Math.abs((a.weight ?? WEIGHT) - WEIGHT) - Math.abs((b.weight ?? WEIGHT) - WEIGHT))[0].file;
}

// What a specimen was drawn from: the font's file, its name, and how this
// script draws. A different one means the specimen is stale.
export function fingerprint(file, name) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(path.join(ROOT, file)));
  hash.update(JSON.stringify([name, SAMPLE, EM, WEIGHT, WIDEST]));
  return hash.digest("hex").slice(0, 16);
}

// A glyph's outline as SVG path data: whole numbers, each point given from
// the last, which is about half the bytes of absolute ones.
function pathData(commands, scale, dx) {
  const round = (v) => Math.round(v);
  const join = (ns) => ns.map((n, i) => (i > 0 && n >= 0 ? " " : "") + n).join("");
  let d = "";
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  for (const c of commands) {
    // Font units go up; the picture's go down.
    const a = c.args.map((v, i) => (i % 2 === 0 ? round(v * scale + dx) : round(-v * scale)));
    if (c.command === "moveTo") {
      d += `M${join(a)}`;
      [x, y] = a;
      [startX, startY] = a;
    } else if (c.command === "lineTo") {
      const [dxTo, dyTo] = [a[0] - x, a[1] - y];
      if (dxTo === 0 && dyTo === 0) continue;
      d += dyTo === 0 ? `h${dxTo}` : dxTo === 0 ? `v${dyTo}` : `l${join([dxTo, dyTo])}`;
      [x, y] = a;
    } else if (c.command === "quadraticCurveTo") {
      d += `q${join([a[0] - x, a[1] - y, a[2] - x, a[3] - y])}`;
      [x, y] = [a[2], a[3]];
    } else if (c.command === "bezierCurveTo") {
      d += `c${join([a[0] - x, a[1] - y, a[2] - x, a[3] - y, a[4] - x, a[5] - y])}`;
      [x, y] = [a[4], a[5]];
    } else if (c.command === "closePath") {
      d += "z";
      [x, y] = [startX, startY];
    }
  }
  return d;
}

// A line of text in a font: its width, its outline, and how far the ink
// goes above and below the baseline, all in EM units.
function draw(font, text) {
  const run = font.layout(text);
  const scale = EM / font.unitsPerEm;
  let x = 0;
  let d = "";
  let top = 0;
  let bottom = 0;
  run.glyphs.forEach((glyph, i) => {
    const at = run.positions[i];
    d += pathData(glyph.path.commands, scale, x + at.xOffset * scale);
    const box = glyph.bbox;
    if (Number.isFinite(box.maxY)) top = Math.max(top, box.maxY * scale);
    if (Number.isFinite(box.minY)) bottom = Math.max(bottom, -box.minY * scale);
    x += at.xAdvance * scale;
  });
  return { width: Math.round(x), d, top: Math.ceil(top), bottom: Math.ceil(bottom) };
}

// A font's name as the tile shows it: on one line, or on two when one would
// be too wide.
function lines(font, name) {
  const whole = draw(font, name);
  const words = name.split(" ");
  if (whole.width <= WIDEST || words.length < 2) return [whole];
  const splits = words.slice(1).map((_, i) => [draw(font, words.slice(0, i + 1).join(" ")), draw(font, words.slice(i + 1).join(" "))]);
  return splits.reduce((best, s) => (Math.max(s[0].width, s[1].width) < Math.max(best[0].width, best[1].width) ? s : best));
}

// The letters of Western European languages past ASCII: À to ÿ but for the
// two signs among them, and Œ and œ.
const LETTERS = [...Array(0x40).keys()].map((i) => String.fromCodePoint(0xc0 + i)).filter((c) => !"×÷".includes(c)).concat("Œ", "œ");
// And the ones past those of Polish, Czech, Slovak, Hungarian, Romanian, the
// South Slavic languages in Latin letters, the Baltic ones and Turkish.
const MORE_LETTERS_OF = [..."ĄąĆćĘęŁłŃńŚśŹźŻżĚěŠšČčŘřŽžŮůĎďŤťŇňĽľĹĺŔŕŐőŰűĂăȘșȚțĐđĞğİıŞşĀāĒēĢģĪīĶķĻļŅņŪūĖėĮįŲų"];

// What a font's files say of it, against what lib/fonts.ts and app/fonts.ts
// do. lib/fonts.test.ts runs it for every font, so a wrong claim fails there.
export async function facts(def, declared) {
  const fontkit = await import("fontkit");
  const problems = [];
  for (const f of declared.files.filter((f) => f.weight !== null)) {
    const drawn = fontkit.openSync(path.join(ROOT, f.file))["OS/2"].usWeightClass;
    if (drawn !== f.weight) problems.push(`app/fonts.ts gives ${path.basename(f.file)} weight ${f.weight}, and it's drawn at ${drawn}`);
  }
  const font = fontkit.openSync(path.join(ROOT, specimenFile(declared)));
  const widths = new Set("0123456789".split("").map((c) => font.glyphForCodePoint(c.codePointAt(0)).advanceWidth));
  const tabular = widths.size === 1 || (font.availableFeatures ?? []).includes("tnum");
  if (tabular !== def.tabular) problems.push(`its figures ${tabular ? "can" : "can't"} share one width: lib/fonts.ts should say tabular: ${tabular}`);
  const capsOnly = font.glyphForCodePoint(97).id === font.glyphForCodePoint(65).id || sameShape(font.glyphForCodePoint(97), font.glyphForCodePoint(65));
  if (capsOnly !== !!def.capsOnly) problems.push(`it ${capsOnly ? "has no" : "has"} small letters: lib/fonts.ts should ${capsOnly ? "say capsOnly: true" : "not say capsOnly"}`);
  const more = moreLettersFile(specimenFile(declared));
  const moreFont = more && fontkit.openSync(path.join(ROOT, more));
  const has = (c) => font.hasGlyphForCodePoint(c.codePointAt(0)) || !!moreFont?.hasGlyphForCodePoint(c.codePointAt(0));
  const lacksMore = MORE_LETTERS_OF.filter((c) => !has(c));
  // A few missing are named; most of them missing is a font for Western
  // European languages.
  const westernOnly = lacksMore.length > MORE_LETTERS_OF.length / 2;
  if (westernOnly !== !!def.westernOnly) problems.push(`it has ${westernOnly ? "few or none" : "most"} of the Central European letters: lib/fonts.ts should ${westernOnly ? "say westernOnly: true" : "not say westernOnly"}`);
  const missing = [...LETTERS.filter((c) => !has(c)), ...(westernOnly ? [] : lacksMore)].join("");
  if (missing !== (def.lacks ?? "")) problems.push(`it lacks ${missing || "no letter"}: lib/fonts.ts should ${missing ? `say lacks: "${missing}"` : "not say lacks"}`);
  const axis = font.variationAxes?.wght;
  const oneWeight = !axis && declared.files.length === 1;
  if (oneWeight !== !!def.oneWeight) problems.push(`it's drawn in ${oneWeight ? "one weight" : "more than one weight"}: lib/fonts.ts should ${oneWeight ? "say oneWeight: true" : "not say oneWeight"}`);
  const range = axis ? `${axis.min} ${axis.max}` : oneWeight ? "100 900" : null;
  if (range !== declared.range) problems.push(`app/fonts.ts should give it ${range ? `weight: "${range}"` : "a weight for each file and none for the family"}, not ${declared.range ? `"${declared.range}"` : "none"}`);
  return problems;
}

function sameShape(a, b) {
  return a.advanceWidth === b.advanceWidth && a.path.commands.length === b.path.commands.length && a.bbox.maxY === b.bbox.maxY;
}

async function main() {
  const check = process.argv.includes("--check");
  const fontkit = await import("fontkit");
  const { FONTS } = await import(pathToFileURL(path.join(ROOT, "lib", "fonts.ts")).href);
  const declared = declaredFonts();
  const problems = [];
  const fonts = {};
  let top = 0;
  let bottom = 0;
  for (const def of FONTS) {
    const d = declared.get(def.id);
    if (!d) {
      problems.push(`${def.name} (${def.id}) isn't declared in app/fonts.ts`);
      continue;
    }
    const file = specimenFile(d);
    let font = fontkit.openSync(path.join(ROOT, file));
    for (const p of await facts(def, d)) problems.push(`${def.name} (${def.id}): ${p}`);
    const axis = font.variationAxes?.wght;
    if (axis) font = font.getVariation({ wght: Math.min(axis.max, Math.max(axis.min, WEIGHT)) });
    const name = lines(font, def.name);
    const sample = draw(font, SAMPLE);
    top = Math.max(top, sample.top, ...name.map((l) => l.top));
    bottom = Math.max(bottom, sample.bottom, ...name.map((l) => l.bottom));
    fonts[def.id] = { from: fingerprint(file, def.name), name: name.map((l) => [l.width, l.d]), sample: [sample.width, sample.d] };
  }
  for (const id of declared.keys()) if (!FONTS.some((f) => f.id === id)) problems.push(`app/fonts.ts declares ${id}, which lib/fonts.ts doesn't list`);
  if (problems.length) {
    for (const p of problems) console.error(`fonts: ${p}`);
    return 1;
  }
  // How far any of them reaches above and below the baseline, so every
  // specimen sits on the same line in a box none is cut by.
  const files = [
    [SPECIMENS, JSON.stringify({ em: EM, sample: SAMPLE, top, bottom, fonts }) + "\n"],
    [MORE_LETTERS, moreLettersCss(declared)],
  ].map(([file, out]) => ({ name: path.relative(ROOT, file), file, out, same: fs.existsSync(file) && fs.readFileSync(file, "utf8") === out }));
  if (check) {
    const stale = files.filter((f) => !f.same);
    for (const f of stale) console.error(`fonts: ${f.name} is stale: run \`npm run fonts\``);
    if (stale.length) return 1;
    console.log(`fonts: ${FONTS.length} checked against their files, and what's made from them is current`);
    return 0;
  }
  for (const f of files) fs.writeFileSync(f.file, f.out);
  console.log(`fonts: ${FONTS.length} read → ${files.map((f) => `${f.name} (${f.out.length} bytes${f.same ? ", unchanged" : ""})`).join(", ")}`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exitCode = await main();
