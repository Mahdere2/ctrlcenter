import { describe, expect, it } from "vitest";
import { uploadedFontCss, uploadedFontNames } from "./uploaded-fonts";
import { uploadedFontSchema, uploadedFontsSchema, uploadedFontsUpdateSchema } from "./schema";
import { fontUsers, nameFromFile } from "./font-use";

const font = (over: Record<string, unknown> = {}) => ({ id: "upload0a1b2c3d", name: "Mine", weight: 400, ...over }) as never;

describe("the uploaded fonts' styles (#825)", () => {
  it("are the face, its variable and the classes that choose it", () => {
    expect(uploadedFontCss([font({ weight: 300, weightMax: 700 })]).split("\n")).toEqual([
      '@font-face{font-family:"upload0a1b2c3d";src:url("/api/fonts/upload0a1b2c3d") format("woff2");font-weight:300 700;font-style:normal;font-display:swap}',
      'html{--font-upload0a1b2c3d:"upload0a1b2c3d",var(--font-jakarta);--font-upload0a1b2c3d-drawn:"upload0a1b2c3d",var(--font-jakarta)}',
      "html.font-upload0a1b2c3d{--font-sans:var(--font-upload0a1b2c3d)}",
      "html.heading-upload0a1b2c3d{--font-heading:var(--font-upload0a1b2c3d-drawn)}",
    ]);
    expect(uploadedFontCss([])).toBe("");
  });

  // Thickened by the browser where text is bold, and never where it's the
  // headings' or the numbers' own font, which had its letters run together.
  it("have a second face, as it's drawn, for a font with no bold in it", () => {
    const faces = (over: Record<string, unknown>) => [...uploadedFontCss([font(over)]).matchAll(/font-family:"([^"]+)".*?font-weight:([^;]+);/g)].map((m) => `${m[1]}: ${m[2]}`);
    expect(faces({})).toEqual(["upload0a1b2c3d: 400", "upload0a1b2c3d drawn: 400 1000"]);
    expect(uploadedFontCss([font()])).toContain('--font-upload0a1b2c3d-drawn:"upload0a1b2c3d drawn",var(--font-jakarta)}');
    expect(faces({ weight: 300, weightMax: 500 })).toEqual(["upload0a1b2c3d: 300 500", "upload0a1b2c3d drawn: 300 1000"]);
    expect(faces({ weight: 700 })).toEqual(["upload0a1b2c3d: 700"]);
    expect(faces({ weight: 200, weightMax: 800 })).toEqual(["upload0a1b2c3d: 200 800"]);
  });

  // They're on every page, in a <style>: nothing anyone typed can be in them,
  // however it came to be in the list.
  it("hold nothing anyone typed", () => {
    const evil = '</style><script>alert(1)</script>"}*{display:none}';
    expect(uploadedFontCss([font({ name: evil })])).toBe(uploadedFontCss([font()]));
    expect(uploadedFontCss([font({ id: evil })])).toBe("");
    expect(uploadedFontCss([font({ id: `upload0a1b2c3d${evil}` })])).toBe("");
    expect(uploadedFontCss([font({ weight: evil, weightMax: evil })])).toBe(uploadedFontCss([font()]));
    expect(uploadedFontCss([font({ weight: 700, weightMax: 300 })])).toContain("font-weight:700;");
  });
});

describe("their names on a page", () => {
  it("are only for someone who may choose a font", () => {
    expect(uploadedFontNames([font({ weightMax: 700 })], "all")).toEqual([{ id: "upload0a1b2c3d", name: "Mine" }]);
    expect(uploadedFontNames([font()], "packs")).toEqual([]);
    expect(uploadedFontNames([font()], "none")).toEqual([]);
  });
});

describe("the list of them in config.yaml", () => {
  it("drops a row that isn't one, and keeps the first of an id", () => {
    const rows = [{ id: "upload0a1b2c3d", name: " Mine " }, { id: "../../etc/passwd", name: "No" }, { id: "upload0a1b2c3d", name: "Again" }, { id: "uploadffffffff", name: "" }, "lora", null];
    expect(uploadedFontsSchema.parse(rows)).toEqual([{ id: "upload0a1b2c3d", name: "Mine", weight: 400 }]);
    expect(uploadedFontsSchema.parse(undefined)).toEqual([]);
    expect(uploadedFontsSchema.parse("lora")).toEqual([]);
  });

  it("keeps the font when only its weight is wrong", () => {
    expect(uploadedFontSchema.parse({ id: "upload0a1b2c3d", name: "Mine", weight: "bold", weightMax: 5000 })).toEqual({ id: "upload0a1b2c3d", name: "Mine", weight: 400 });
  });

  it("is refused whole from a backup with one twice", () => {
    expect(uploadedFontsUpdateSchema.safeParse([font(), font()]).success).toBe(false);
  });
});

describe("what uses one", () => {
  const id = "upload0a1b2c3d";
  it("is the site in any of its fonts, its own beneath a theme's too, and each theme", () => {
    expect(fontUsers(id, {}, [])).toEqual([]);
    for (const site of [{ font: id }, { fontLight: id }, { headingFont: id }, { headingFontLight: id }, { typography: { numberFont: id } }, { typographyLight: { numberFont: id } }, { ownType: { font: id } }] as const)
      expect(fontUsers(id, site, []), JSON.stringify(site)).toEqual(["the site's look"]);
    expect(fontUsers(id, { font: "lora" }, [{ name: "Tide", headingFont: id }, { name: "Ledger", font: "lora" }])).toEqual(["the Tide theme"]);
  });

  it("is offered a name from its file's", () => {
    for (const [file, name] of [
      // A number after one that's already a font here, which would be refused.
      ["Inter-VariableFont_opsz,wght.woff2", "Inter 2"],
      ["source-sans-3-latin-400-normal.woff2", "Source Sans 3 2"],
      ["pt-serif.woff2", "PT Serif"],
      ["MrDafoe-Regular.woff2", "Mr Dafoe"],
      ["Mine.woff2", "Mine 3"],
      ["GrandHotel-Regular.woff2", "Grand Hotel"],
      ["Recursive[slnt,wght].woff2", "Recursive"],
      ["Überschrift Bold.WOFF2", "Überschrift Bold"],
      [".woff2", ""],
    ])
      expect(nameFromFile(file, [{ id, name: "Mine" }, { id: "uploadffffffff", name: "mine 2" }]), file).toBe(name);
    expect(nameFromFile(`${"Long".repeat(30)}.woff2`).length).toBeLessThanOrEqual(60);
  });
});
