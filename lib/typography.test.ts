import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  HEADING_SPACINGS,
  HEADING_WEIGHTS,
  TEXT_SIZES,
  isDefaultTypography,
  normalizeTypography,
  sanitizeTypography,
  typographyEqual,
  typographySummary,
  withTypography,
} from "./typography";
import { fontById, fontName, type FontId } from "./fonts";
import { themePaint, typeScope } from "./theme-paint";

describe("type settings (#824)", () => {
  it("keeps only what isn't standard, and only what this build knows", () => {
    expect(normalizeTypography({ textSize: "large", headingWeight: "standard", headingCase: "uppercase" })).toEqual({ textSize: "large" });
    expect(normalizeTypography({ textSize: "huge", headingWeight: "black", headingSpacing: "wider", headingCase: "title", numberFont: "comic" })).toEqual({});
    expect(normalizeTypography({ textSize: "standard", numberFont: "jetbrains" })).toEqual({ numberFont: "jetbrains" });
    for (const junk of [null, undefined, "large", 3, []]) expect(normalizeTypography(junk)).toEqual({});
  });

  it("reads settings that are all standard as none", () => {
    expect(sanitizeTypography({})).toBeNull();
    expect(sanitizeTypography({ textSize: "standard" })).toBeNull();
    expect(sanitizeTypography({ headingCase: "smallcaps" })).toEqual({ headingCase: "smallcaps" });
    expect(isDefaultTypography(null)).toBe(true);
    expect(isDefaultTypography({ headingSpacing: "standard" })).toBe(true);
    expect(isDefaultTypography({ headingSpacing: "wide" })).toBe(false);
  });

  it("compares them by what they set", () => {
    expect(typographyEqual(null, {})).toBe(true);
    expect(typographyEqual(undefined, { textSize: "standard" })).toBe(true);
    expect(typographyEqual({ textSize: "large", numberFont: "inter" }, { numberFont: "inter", textSize: "large" })).toBe(true);
    expect(typographyEqual({ textSize: "large" }, { textSize: "small" })).toBe(false);
    expect(typographyEqual({ numberFont: "inter" }, null)).toBe(false);
  });

  it("changes one part and keeps the rest, null once all are standard", () => {
    expect(withTypography({ textSize: "large" }, { headingWeight: "bold" })).toEqual({ textSize: "large", headingWeight: "bold" });
    expect(withTypography({ textSize: "large", numberFont: "inter" }, { numberFont: undefined })).toEqual({ textSize: "large" });
    expect(withTypography({ textSize: "large" }, { textSize: "standard" })).toBeNull();
    expect(withTypography(null, { headingCase: "uppercase" })).toBeNull();
  });

  it("names them in a few words", () => {
    const name = (id: FontId) => fontName(id, []);
    expect(typographySummary(null, name)).toEqual([]);
    expect(typographySummary({ textSize: "large", headingWeight: "bold", headingCase: "smallcaps", numberFont: "jetbrains" }, name)).toEqual([
      "Large text",
      "Bold headings",
      "Small caps",
      `Numbers in ${fontById("jetbrains").name}`,
    ]);
    expect(typographySummary({ headingCase: "normal", headingSpacing: "wide" }, name)).toEqual(["Wide headings", "Labels as written"]);
  });
});

// The resolver is serialized into the page, so it can't import these: its
// own copy of each factor is held to the one the controls show.
describe("the resolver's factors are the ones the settings name", () => {
  const paint = (typography: Record<string, string>) =>
    themePaint.computePaint({ dark: true, background: null, foreground: null, accentFrom: "#000000", accentTo: "#000000", typography });

  it("for every text size", () => {
    for (const s of TEXT_SIZES) {
      expect(paint({ textSize: s.id }).vars["--text-size"]).toBe(s.factor === 1 ? null : String(s.factor));
    }
  });

  it("for every heading weight", () => {
    for (const w of HEADING_WEIGHTS) {
      expect(paint({ headingWeight: w.id }).vars["--heading-weight"]).toBe(w.weight === null ? null : String(w.weight));
    }
  });

  it("for every letter spacing", () => {
    for (const s of HEADING_SPACINGS) {
      expect(paint({ headingSpacing: s.id }).vars["--heading-spacing"]).toBe(s.em === 0 ? null : `${s.em}em`);
    }
  });
});

// A size written out in a class (`text-[11px]`) reads no token, so
// app/globals.css restates each by its class for the theme's text size. One
// that isn't restated there would stay as it is under large text.
describe("sizes written out follow the text size", () => {
  const root = join(__dirname, "..");
  const css = readFileSync(join(root, "app/globals.css"), "utf8");
  const restated = new Set([...css.matchAll(/\[class~="(text-\[[0-9.]+(?:px|rem)\])"\]/g)].map((m) => m[1]));

  function sources(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) sources(path, out);
      else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(path);
    }
    return out;
  }
  const files = ["app", "components", "lib"].flatMap((d) => sources(join(root, d)));
  // Every use, with what stands before it: a variant's colon, or nothing.
  const uses = files.flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(/([\w\]:-]?)(text-\[[0-9.]+(?:px|rem)\])/g)].map((m) => ({ file: file.slice(root.length + 1), before: m[1], size: m[2] }))
  );

  it("finds the sizes it's about", () => {
    expect(uses.length).toBeGreaterThan(100);
    expect(restated.size).toBeGreaterThan(5);
  });

  it("each is restated in app/globals.css", () => {
    const missing = [...new Set(uses.filter((u) => !restated.has(u.size)).map((u) => `${u.size} (${u.file})`))];
    expect(missing).toEqual([]);
  });

  it("and none restated there has gone from the source", () => {
    const used = new Set(uses.map((u) => u.size));
    expect([...restated].filter((s) => !used.has(s))).toEqual([]);
  });

  // Under a variant the class isn't the one restated (`sm:text-[11px]`),
  // so the factor is written into it:
  // `sm:text-[length:calc(11px*var(--text-grow))]`.
  it("none is under a variant", () => {
    expect(uses.filter((u) => u.before === ":").map((u) => `${u.size} (${u.file})`)).toEqual([]);
  });

  // The restated rule wins over a variant's size on the same element
  // (`text-[10px] sm:text-sm` would stay 10px), so an element with both
  // puts the written-out one under a variant too.
  it("none shares an element with a variant's size", () => {
    const bare = /(?<![\w\]:-])text-\[[0-9.]+(?:px|rem)\]/;
    const variant = /[\w\])]:text-(?:\[[^\]]+\]|xs|sm|base|lg|xl|[2-9]xl)(?![\w-])/;
    const both = files.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => bare.test(line) && variant.test(line))
        .map((line) => `${file.slice(root.length + 1)}: ${line.trim().slice(0, 120)}`)
    );
    expect(both).toEqual([]);
  });
});

// The try-out: the font for numbers was on some times and stats and not
// on the same ones elsewhere. A figure with its unit takes it
// (`tabular-nums`), wherever it's shown.
describe("the font for numbers is on the same figures everywhere", () => {
  const src = (file: string) => readFileSync(join(__dirname, "..", file), "utf8");

  it("sunrise and sunset, in the calendar's header card as in its day panel", () => {
    expect(src("components/calendar/DayPanel.tsx")).toMatch(/tabular-nums[^>]*>\s*<span[^>]*>\{times \? `\$\{times\.rise\}/);
    const header = src("components/calendar/TodayHeader.tsx");
    expect(header).toMatch(/<span className="[^"]*\btabular-nums\b[^"]*">\{times\.rise\}/);
    expect(header).toMatch(/<span className="[^"]*\btabular-nums\b[^"]*">\{times\.set\}/);
  });

  it("an app's average response time, on its own page as in the list", () => {
    expect(src("components/StatusPage.tsx")).toMatch(/tabular-nums[\s\S]{0,400}avg \{latency\.avg\} ms/);
    expect(src("components/StatusDetail.tsx")).toMatch(/className="[^"]*\btabular-nums\b[^"]*">\s*\{lat \? `avg/);
  });
});

// The try-out: labels in small capitals were too small to read at 10 and
// 11px, and tight spacing ran a label's words together.
describe("section labels stay readable however the headings are set", () => {
  const css = readFileSync(join(__dirname, "..", "app/globals.css"), "utf8");
  const rule = (selector: string) => {
    const at = css.indexOf(`\n${selector} {`);
    expect(at, selector).toBeGreaterThan(-1);
    return css.slice(at, css.indexOf("\n}", at));
  };

  it("sets a label in small capitals larger, by the factor the resolver gives", () => {
    const paint = (headingCase: string) =>
      themePaint.computePaint({ dark: true, background: null, foreground: null, accentFrom: "#000000", accentTo: "#000000", typography: { headingCase } }).vars["--label-size"];
    expect([paint("smallcaps"), paint("normal"), paint("uppercase")]).toEqual(["1.4", null, null]);
    // Every size a label is drawn at reads the factor: the tokens, and the
    // sizes written out by way of --text-grow.
    const label = rule(".section-label");
    for (const token of ["--text-grow", "--text-xs", "--text-sm"]) expect(label).toMatch(new RegExp(`${token}: calc\\([^;]*var\\(--label-size, 1\\)`));
    // And a preview of a theme that isn't in them is drawn at its own size.
    expect(typeScope({ headingCase: "smallcaps" }).style["--label-size"]).toBe("1.4");
    expect(typeScope(null).style["--label-size"]).toBe("1");
  });

  it("keeps a label's letters from closing up, and its words apart, under tight spacing", () => {
    expect(rule("[data-heading-spacing] .section-label")).toMatch(/letter-spacing: max\(0em, calc\(var\(--tw-tracking, 0em\) \+ var\(--heading-spacing, 0em\)\)\)/);
    expect(rule('[data-heading-spacing="tight"] .section-label')).toMatch(/word-spacing: 0\.\d+em/);
  });
});

// The review's 2: at large text the header card's clock was cut on phones
// from 402 to about 430px. The steps its figures take end at 22rem, and
// large text needs more than that: it holds until the card is 28rem.
describe("text sized to its card holds until the card has room for it larger", () => {
  const css = readFileSync(join(__dirname, "..", "app/globals.css"), "utf8");

  it("under 28rem, which every phone's header card is", () => {
    const held = /@container \(width < ([\d.]+)rem\) \{\s*\.type-fit \{\s*--text-size: var\(--text-hold\);/.exec(css);
    expect(held?.[1]).toBe("28");
    // A phone is under 48rem wide, less the page's 1.5rem either side: its
    // card is under 45rem, and the widest that's still one hand's is 460px.
    expect(460 - 48).toBeLessThan(28 * 16);
    expect(readFileSync(join(__dirname, "..", "components/TimeWeather.tsx"), "utf8")).toMatch(/const row = `type-fit /);
  });
});

// #1300: an iPhone zooms the page into a field whose text is under 16px,
// and leaves it zoomed. On a phone, and on any touch screen, since an
// iPhone on its side is wider than the stylesheet's phone.
describe("a field's text is 16px or more on a touch screen", () => {
  const css = readFileSync(join(__dirname, "..", "app/globals.css"), "utf8");
  const at = css.indexOf("@media (width < 48rem), (pointer: coarse) {\n  input,\n  select,\n  textarea {");
  const block = css.slice(at, css.indexOf("\n}\n", at));

  it("has a floor in px under every size a field reads, and grows from there", () => {
    expect(at).toBeGreaterThan(-1);
    for (const [token, rem] of [["--text-xs", "0.75"], ["--text-sm", "0.875"], ["--text-base", "1"], ["--text-lg", "1.125"]]) {
      expect(block).toContain(`${token}: max(16px, calc(${rem}rem * var(--text-grow)));`);
    }
    expect(block).toContain("--text-xl: max(16px,");
  });

  it("and under one that takes its size from around it, or has it written out", () => {
    expect(block).toMatch(/@layer base \{\s*input,\s*select,\s*textarea \{\s*font-size: max\(16px, calc\(1em \/ var\(--text-hold\)\)\);/);
    expect(block).toMatch(/:is\(input, select, textarea\)\[class\*="text-\["\] \{\s*font-size: var\(--text-base\);/);
  });

  it("never by stopping a pinch from zooming", () => {
    const layout = readFileSync(join(__dirname, "..", "app/layout.tsx"), "utf8");
    expect(layout).not.toMatch(/maximumScale|userScalable|maximum-scale|user-scalable/);
  });
});
