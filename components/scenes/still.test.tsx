import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BASE_THEMES, SCENES, type MotionLevel } from "@/lib/theme";
import Vellum from "./Vellum";
import Wash, { washTone } from "./Wash";
import Graph from "./Graph";
import Noise from "./Noise";
import { themePaint } from "@/lib/theme-paint";
import { grainTile, lamp, luminance, mix, paperTile, PEAK, relief, shaded, spare, squaredTile, type Rgb } from "./texture";
import { looksFor } from "./looks.fixture";
import type { SceneLook, SceneProps } from "./index";

// The still sheets (#836): quiet backdrops for anyone who finds motion
// distracting, so what they promise is what they don't do.
const SHEETS = { vellum: Vellum, wash: Wash, graph: Graph, noise: Noise };

const props = (over: Partial<SceneProps> = {}): SceneProps => ({
  light: false,
  motion: "normal",
  accentFrom: "#a78bfa",
  accentTo: "#22d3ee",
  looks: looksFor(),
  ...over,
});

const markup = (id: keyof typeof SHEETS, over: Partial<SceneProps> = {}) => {
  const Sheet = SHEETS[id];
  return renderToStaticMarkup(<Sheet {...props(over)} />);
};

// A sheet as one look has it: both modes carry the same paint.
const onLook = (id: keyof typeof SHEETS, look: SceneLook) => markup(id, { looks: { dark: look, light: look } });

// Every look of the picker, for a mode.
type Colors = { background: string; foreground: string; accentFrom: string; accentTo: string };
const looksIn = (mode: "dark" | "light"): { name: string; look: SceneLook }[] => [
  { name: "the default", look: looksFor()[mode] },
  ...BASE_THEMES.map((theme) => {
    const c: Colors = theme[mode];
    return {
      name: theme.name,
      look: {
        mode,
        light: mode === "light",
        pageColor: c.background,
        inkColor: c.foreground,
        accentFrom: c.accentFrom,
        accentTo: c.accentTo,
        wallpaper: false,
      },
    };
  }),
];

const ids = Object.keys(SHEETS) as (keyof typeof SHEETS)[];

describe("the still sheets", () => {
  it("are marked still in the catalog", () => {
    for (const id of ids) expect(SCENES.find((s) => s.id === id)?.still, id).toBe(true);
  });

  // A component with no hook has no effect to start a timer, a loop or a
  // listener from, and none to leave running: called as a plain function, a
  // hook would throw.
  it("run nothing: no hook, so no effect, timer, loop or listener", () => {
    for (const id of ids) {
      const Sheet = SHEETS[id] as (p: SceneProps) => unknown;
      expect(() => Sheet(props()), id).not.toThrow();
    }
  });

  it("draw the same whatever the motion level", () => {
    const levels: MotionLevel[] = ["normal", "calm", "off"];
    for (const id of ids) {
      const drawn = levels.map((motion) => markup(id, { motion }));
      expect(new Set(drawn).size, id).toBe(1);
    }
  });

  // The server draws a page before anyone knows which mode the visitor's
  // device asks for: light's white relief on a dark page is a glaring grid
  // until the scripts run.
  it("carry both modes' paint in every layer, for the stylesheet to pick", () => {
    for (const id of ids) {
      expect(markup(id, { light: true }), id).toBe(markup(id, { light: false }));
      const layers = [...markup(id).matchAll(/class="scene-(?:tile|sheet)" style="([^"]*)"/g)]
        .map((m) => m[1])
        .filter((style) => !style.includes("mask-image"));
      expect(layers.length, id).toBeGreaterThan(1);
      for (const style of layers) {
        const dark = /--on-dark:([^;]+)/.exec(style)?.[1];
        const light = /--on-light:([^;]+)/.exec(style)?.[1];
        expect(dark, id).toBeTruthy();
        expect(light, id).toBeTruthy();
        expect(light, id).not.toBe(dark);
        expect(style, id).not.toMatch(/background/);
      }
    }
  });

  it("animate nothing, and draw on no canvas", () => {
    for (const id of ids) {
      const html = markup(id);
      expect(html, id).not.toMatch(/animate-|animation|transition|<canvas|<video/);
    }
  });

  // Everything is made here: the only pictures are the tiles written in
  // texture.ts, carried in the page itself.
  it("download nothing", () => {
    for (const id of ids) {
      const html = markup(id);
      const urls = html.match(/url\([^)]*\)/g) ?? [];
      for (const url of urls) expect(url.startsWith("url(&quot;data:image/svg+xml,"), `${id}: ${url.slice(0, 60)}`).toBe(true);
      expect(html, id).not.toMatch(/<img|src=|backdrop-filter/);
    }
  });

  it("take the scene's root, so Intensity and the page's layers apply as to any scene", () => {
    for (const id of ids) {
      expect(markup(id), id).toMatch(
        /^<div aria-hidden="true" class="scene-root scene-still pointer-events-none fixed inset-0 -z-10 overflow-hidden">/
      );
    }
  });

  // 60 times any zoom step a browser offers, on a 1x or a 2x screen, is a
  // whole number of device pixels: tiles meet without a seam.
  it("repeat on tiles whose sides are multiples of 60px", () => {
    for (const id of ids) {
      const sizes = [...markup(id).matchAll(/--tile-size:(\d+)px/g)].map((m) => Number(m[1]));
      expect(sizes.length, id).toBeGreaterThan(0);
      for (const size of sizes) expect(size % 60, `${id}: ${size}`).toBe(0);
    }
  });

});

// The text over a sheet sets how strong it may be (texture.ts).
describe("the marks toward the ink", () => {
  const textured = ["vellum", "graph", "noise"] as const;
  const inks = (html: string) =>
    [...html.matchAll(/var\(--scene-from\) (\d+)%, var\(--fg\)\) ([\d.]+)%, transparent\)/g)].map((m) => ({
      lean: Number(m[1]) / 100,
      alpha: Number(m[2]) / 100,
    }));

  it("are a tenth of the ink at most", () => {
    for (const id of textured) {
      const found = inks(markup(id));
      expect(found.length, id).toBeGreaterThan(1);
      for (const { alpha } of found) expect(alpha, id).toBeLessThanOrEqual(0.1);
    }
  });

  // White on black and black on white have their quiet text at 7:1, so what
  // PEAK takes twice over there still leaves it well past 4.5:1.
  it("are twice as plain on black and on white, where the text has more to spare", () => {
    const pages = { dark: { pageColor: "#000000", inkColor: "#ffffff" }, light: { pageColor: "#ffffff", inkColor: "#000000" } };
    expect(spare(pages.dark)).toBe(2);
    expect(spare(pages.light)).toBe(2);
    expect(spare({ pageColor: "#ffffff", inkColor: "#181b24" })).toBe(1);
    expect(spare(looksFor().dark)).toBe(1);
    for (const mode of ["dark", "light"] as const) expect(7 / (1 + 2 * PEAK[mode]), mode).toBeGreaterThan(5.9);
  });

  // One pixel of a line or a speck at its most opaque, against the page
  // bare: what the text over it gives up there, on every palette. A light
  // page has a page-colour wash at 40% over every scene.
  it("take no more of the text's contrast than PEAK, at any pixel", () => {
    for (const mode of ["dark", "light"] as const) {
      for (const { name, look } of looksIn(mode)) {
        const page = themePaint.hexToRgb(look.pageColor)!;
        const ink = themePaint.hexToRgb(look.inkColor)!;
        const accent =
          mode === "light"
            ? (themePaint.deepenForLight(look.accentFrom).split(",").map(Number) as Rgb)
            : themePaint.hexToRgb(look.accentFrom)!;
        for (const id of textured) {
          for (const { lean, alpha } of inks(onLook(id, look))) {
            const seen = mix(page, mix(ink, accent, lean), alpha * (look.light ? 0.6 : 1));
            const cost = Math.abs((luminance(seen) + 0.05) / (luminance(page) + 0.05) - 1);
            expect(cost, `${id} on ${name}, ${mode}`).toBeLessThanOrEqual(PEAK[mode] * spare(look));
            // Under a high contrast palette, they aren't gone.
            if (spare(look) > 1) expect(cost, `${id} on ${name}, ${mode}`).toBeGreaterThan(PEAK[mode] * 0.9);
            // And they are still there: at least a fiftieth of the ink.
            expect(alpha, `${id} on ${name}, ${mode}`).toBeGreaterThanOrEqual(0.02);
          }
        }
      }
    }
  });

  it("are thinner where the accent is brighter than the page can take", () => {
    const alpha = (accentFrom: string, pageColor: string) =>
      inks(onLook("graph", { ...looksFor().dark, accentFrom, pageColor }))[0].alpha;
    expect(alpha("#a3e635", "#2a3337")).toBeLessThan(alpha("#a78bfa", "#06070d"));
  });

  it("fall back to a faint mark for a colour that can't be weighed", () => {
    expect(inks(markup("noise", { looks: looksFor({ pageColor: "canvas" }) }))[0].alpha).toBe(0.04);
  });

  // The rest of a sheet: white on a light page, black on a dark one, away
  // from the text's own colour in both.
  it("are matched by relief that costs text nothing", () => {
    expect(relief(true, 0.9, "#eceef3")).toBe("rgb(255 255 255 / 0.9)");
    expect(relief(false, 0.5, "#06070d")).toBe("rgb(0 0 0 / 0.5)");
    expect(relief(false, 0.5, "#2a3337")).toBe("rgb(0 0 0 / 0.145)");
    for (const id of textured) {
      const html = markup(id);
      expect(/--on-light:rgb\(255 255 255 \/ [\d.]+\)/.test(html), id).toBe(true);
      if (id !== "vellum") expect(/--on-dark:rgb\(0 0 0 \/ [\d.]+\)/.test(html), id).toBe(true);
    }
  });
});

// Vellum's: from the top left corner, in both modes.
describe("the light on Vellum", () => {
  const lighting = (html: string, mode: "dark" | "light") => new RegExp(`--on-${mode}:(radial[^;"]+)`).exec(html)![1];

  it("lifts the near corner and shades the far one, in both modes", () => {
    const near = /at 0% 10%, ([^;]*?), transparent 75%/;
    const far = /at 100% 100%, ([^;]*?), transparent 70%/;
    const dark = lighting(markup("vellum"), "dark");
    // The stock violet, lightened: blue leads, and green comes last.
    const [r, g, b] = /^rgb\((\d+) (\d+) (\d+) \/ 0\.\d+\)$/.exec(near.exec(dark)![1])!.slice(1).map(Number);
    expect(b).toBeGreaterThan(r);
    expect(r).toBeGreaterThan(g);
    expect(far.exec(dark)![1]).toMatch(/^rgb\(0 0 0/);
    const light = lighting(markup("vellum"), "light");
    expect(near.exec(light)![1]).toMatch(/^rgb\(255 255 255/);
    expect(far.exec(light)![1]).toContain("var(--fg)");
  });

  const cost = (look: SceneLook, color: Rgb, alpha: number) => {
    const page = themePaint.hexToRgb(look.pageColor)!;
    return Math.abs((luminance(mix(page, color, alpha)) + 0.05) / (luminance(page) + 0.05) - 1);
  };

  it("takes no more than its budget on a dark page, and nearly all of it, on every palette", () => {
    for (const { name, look } of looksIn("dark")) {
      const [r, g, b, alpha] = /rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/.exec(lamp(look, 0.045))!.slice(1).map(Number);
      const taken = cost(look, [r, g, b], alpha) / spare(look);
      expect(taken, name).toBeLessThanOrEqual(0.0453);
      expect(taken, name).toBeGreaterThan(0.036);
    }
  });

  it("shades a light one as little", () => {
    for (const { name, look } of looksIn("light")) {
      const alpha = Number(/var\(--fg\) ([\d.]+)%/.exec(shaded(look, 0.015))![1]) / 100;
      expect(cost(look, themePaint.hexToRgb(look.inkColor)!, alpha * 0.6) / spare(look), name).toBeLessThanOrEqual(0.0151);
    }
  });
});

describe("the tiles", () => {
  it("are the same every time, and differ by seed", () => {
    const sheet = { size: 300, fibres: 40, tooth: true };
    expect(paperTile({ ...sheet, seed: 7 })).toEqual(paperTile({ ...sheet, seed: 7 }));
    expect(paperTile({ ...sheet, seed: 7 }).image).not.toBe(paperTile({ ...sheet, seed: 8 }).image);
    expect(grainTile({ size: 120, seed: 1, from: 0.5, to: 0.9 }).image).not.toBe(
      grainTile({ size: 120, seed: 2, from: 0.5, to: 0.9 }).image
    );
  });

  // What a browser makes of them: a picture that doesn't parse draws nothing,
  // and a # left as it is would cut the address short.
  it("are whole pictures", () => {
    for (const id of ids) {
      const images = [...markup(id).matchAll(/url\(&quot;data:image\/svg\+xml,(.*?)&quot;\)/g)].map((m) => m[1]);
      expect(images.length, id).toBeGreaterThan(0);
      for (const image of images) {
        expect(image, id).not.toMatch(/[#<>'"]/);
        const doc = new DOMParser().parseFromString(decodeURIComponent(image), "image/svg+xml");
        expect(doc.querySelector("parsererror"), id).toBeNull();
        expect(doc.documentElement.nodeName, id).toBe("svg");
        for (const used of doc.querySelectorAll("[filter]")) {
          const name = /url\(#(\w+)\)/.exec(used.getAttribute("filter")!)![1];
          expect(doc.getElementById(name), id).not.toBeNull();
        }
      }
    }
  });

  it("have grain: clear where the noise is at `from`, solid at `to`", () => {
    const grain = decodeURIComponent(grainTile({ size: 120, seed: 1, from: 0.5, to: 0.9 }).image);
    const matrix = /values='([^']*)'/.exec(grain)![1].split(" ").map(Number);
    expect(matrix).toHaveLength(20);
    const [r, , , a, offset] = matrix.slice(15);
    const gain = r || a;
    expect(gain * 0.5 + offset).toBeCloseTo(0, 1);
    expect(gain * 0.9 + offset).toBeCloseTo(1, 1);
  });

  it("wrap: the noise is stitched, and a fibre that leaves comes back in", () => {
    const tile = decodeURIComponent(paperTile({ size: 300, seed: 7, fibres: 40, tooth: true }).image);
    expect(tile).toContain("stitchTiles='stitch'");
    // Once a tile to the left, once a tile up, and once both.
    expect([...tile.matchAll(/<use href='#f'((?: [xy]='[^']*')+)\/>/g)].map((m) => m[1].trim())).toEqual([
      "x='-300'",
      "y='-300'",
      "x='-300' y='-300'",
    ]);
    expect(decodeURIComponent(grainTile({ size: 120, seed: 1, from: 0.5, to: 0.9 }).image)).toContain(
      "stitchTiles='stitch'"
    );
  });

  it("rule squared paper on whole pixels, the tile one heavy square", () => {
    const tile = squaredTile({ cell: 12, every: 5, thin: 0.55 });
    expect(tile.size).toBe(60);
    const lines = [...decodeURIComponent(tile.image).matchAll(/M(?:0 )?([\d.]+)(?: 0)?[vh]/g)].map((m) => Number(m[1]));
    expect(lines).toHaveLength(10);
    for (const at of lines) expect(at % 1).toBe(0.5);
    expect(new Set(lines)).toEqual(new Set([0.5, 12.5, 24.5, 36.5, 48.5]));
  });
});

describe("the wash's strength", () => {
  const hex = (c: string) => themePaint.hexToRgb(c)!;
  // What contrast is worked out from: a colour's luminance, plus 0.05.
  const weight = (rgb: Rgb) => luminance(rgb) + 0.05;

  // The page under the wash at its strongest against the page bare: what
  // the text over it gives up, whatever the palette.
  it("lifts a dark page by 4.5% of what contrast is measured from, and with a speck of its dither by PEAK at most", () => {
    const dither = Number(/var\(--fg\) ([\d.]+)%, transparent/.exec(markup("wash"))![1]) / 100;
    for (const { name, look } of looksIn("dark")) {
      for (const accent of [look.accentFrom, look.accentTo]) {
        const tone = washTone(look, accent)!;
        const page = hex(look.pageColor);
        const washed = mix(page, tone.color, tone.alpha);
        const lift = (weight(washed) / weight(page) - 1) / spare(look);
        expect(lift, `${name} ${accent}`).toBeGreaterThan(0.03);
        expect(lift, `${name} ${accent}`).toBeLessThanOrEqual(0.0451);
        const speck = (weight(mix(washed, hex(look.inkColor), dither)) / weight(page) - 1) / spare(look);
        expect(speck, `${name} ${accent}`).toBeLessThanOrEqual(PEAK.dark);
      }
    }
  });

  // A light page has a page-colour wash at 40% over every scene, so 60% of
  // the tint comes through.
  const on = (over: Partial<SceneLook>, mode: "dark" | "light" = "light"): SceneLook => ({ ...looksFor()[mode], ...over });
  const cost = (look: SceneLook, accent: string) => {
    const tone = washTone(look, accent)!;
    const page = hex(look.pageColor);
    return 1 - weight(mix(page, tone.color, tone.alpha * 0.6)) / weight(page);
  };

  it("darkens a light page by 1.8% at most, a white one with black text by 6%, and never brightens it at its colours", () => {
    for (const { name, look } of looksIn("light")) {
      const most = spare(look) > 1 ? 0.0601 : 0.0181;
      for (const accent of [look.accentFrom, look.accentTo]) {
        expect(cost(look, accent), `${name} ${accent}`).toBeGreaterThanOrEqual(-0.001);
        expect(cost(look, accent), `${name} ${accent}`).toBeLessThanOrEqual(most);
      }
    }
  });

  // What's seen of it: how far a channel is, in levels of 255, between the
  // wash at a corner and between the two, through the wash over a light
  // page. It was 2 on a page of its accent's own hue (#836's try-out).
  it("shows on a light page, on every palette", () => {
    for (const { name, look } of looksIn("light")) {
      const paint = /--on-light:([^;]+)/.exec(onLook("wash", look))![1];
      const stops = [...paint.matchAll(/rgb\(([\d.]+) ([\d.]+) ([\d.]+) \/ 1\) (\d+)%/g)].map((m) => m.slice(1).map(Number));
      expect(stops, name).toHaveLength(13);
      const at = (where: number) => stops.find((s) => s[3] === where)!;
      for (const corner of [6, 100]) {
        const levels = Math.max(...[0, 1, 2].map((c) => Math.abs(at(corner)[c] - at(50)[c]))) * 0.6;
        expect(levels, `${name}, at ${corner}%`).toBeGreaterThan(4.5);
      }
      // Nothing between them is darker than the page.
      expect(luminance(at(50).slice(0, 3) as Rgb), name).toBeGreaterThanOrEqual(luminance(hex(look.pageColor)) - 1e-6);
    }
  });

  it("holds that for an accent that is nearly black, too", () => {
    for (const page of ["#eceef3", "#ffffff", "#c0c0c0"]) {
      for (const accent of ["#000033", "#010000", "#000000", "#001a00"]) {
        expect(cost(on({ pageColor: page }), accent), `${accent} on ${page}`).toBeLessThanOrEqual(0.0185);
      }
    }
  });

  it("is thinner for a brighter accent, and tints a light page only as far as the accent has colour", () => {
    const dark = looksFor().dark;
    expect(washTone(dark, "#bef264")!.alpha).toBeLessThan(washTone(dark, "#7c3aed")!.alpha);
    const page = hex("#efeff0");
    const spread = (c: Rgb) => Math.max(...c.map((v, i) => Math.abs(v - page[i])));
    expect(spread(washTone(on({ pageColor: "#efeff0" }), "#52525b")!.color)).toBeLessThan(6);
    expect(spread(washTone(on({ pageColor: "#efeff0" }), "#7c3aed")!.color)).toBeGreaterThan(10);
  });

  it("covers a light page whole, but leaves a wallpaper under it in sight", () => {
    expect(washTone(on({}), "#a78bfa")!.alpha).toBe(1);
    expect(washTone(on({ wallpaper: true }), "#a78bfa")!.alpha).toBeLessThan(0.5);
  });

  it("leaves a colour it can't read to the stylesheet's own", () => {
    expect(washTone(on({ pageColor: "not a colour" }, "dark"), "#a78bfa")).toBeNull();
    expect(markup("wash", { looks: looksFor({ accentFrom: "rebeccapurple" }) })).toContain("var(--scene-from)");
  });
});
