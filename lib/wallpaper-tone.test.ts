import { describe, expect, it } from "vitest";
import { toneOf } from "./wallpaper-tone";

type Rgba = [number, number, number, number];
// A picture `w` by `h`, each pixel from where it is.
const picture = (w: number, h: number, at: (x: number, y: number) => Rgba) =>
  Array.from({ length: w * h }, (_, i) => at(i % w, Math.floor(i / w))).flat();
const WHITE: Rgba = [255, 255, 255, 255];
const BLACK: Rgba = [0, 0, 0, 255];

describe("toneOf (#1367)", () => {
  it("has one color for a plain picture", () => {
    expect(toneOf(picture(16, 9, () => [30, 60, 90, 255]), 16, 9, 4)).toEqual(Array(4).fill("#1e3c5aff"));
  });

  it("finds the brightest and the darkest part, as frost blurs them and as they are", () => {
    // Half white, half black.
    const [bright, dark, sharpest, darkest] = toneOf(picture(32, 16, (x) => (x < 16 ? WHITE : BLACK)), 32, 16, 4);
    expect([bright, dark, sharpest, darkest]).toEqual(["#ffffffff", "#000000ff", "#ffffffff", "#000000ff"]);
  });

  it("runs a fine pattern together under frost, and not without it", () => {
    const [bright, dark, sharpest, darkest] = toneOf(picture(32, 16, (x, y) => ((x + y) % 2 ? WHITE : BLACK)), 32, 16, 4);
    expect([bright, dark]).toEqual(["#808080ff", "#808080ff"]);
    expect([sharpest, darkest]).toEqual(["#ffffffff", "#000000ff"]);
  });

  it("doesn't go by a few points of light", () => {
    const stars = toneOf(picture(64, 32, (x, y) => (x % 16 === 3 && y % 16 === 5 ? WHITE : [6, 8, 20, 255])), 64, 32, 4);
    expect(stars[2]).toBe("#060814ff");
  });

  it("keeps how see-through a pattern is, with the color it has", () => {
    const [bright] = toneOf(picture(8, 8, () => [200, 100, 50, 51]), 8, 8, 4);
    expect(bright).toBe("#c8643233");
    expect(toneOf(picture(8, 8, () => [0, 0, 0, 0]), 8, 8, 4)[0]).toBe("#00000000");
  });
});
