import { describe, it, expect } from "vitest";
import { stretch, toneRange } from "./icon-range";

// Points of a color, as a canvas has them, and how light CSS leaves a value.
const points = (...of: [hex: string, count: number, seen?: number][]) =>
  of.flatMap(([hex, count, seen = 255]) => Array.from({ length: count }, () => [...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), seen]).flat());
const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const through = (filter: string | undefined, l: number) => {
  const [, b, c] = /^grayscale\(1\) brightness\(([\d.]+)\) contrast\(([\d.]+)\)$/.exec(filter!)!.map(Number);
  return (Math.min(1, l * b) - 0.5) * c + 0.5;
};

describe("an icon's range of light (#1381)", () => {
  it("is from its darkest part to its lightest, a stray point or a soft edge aside", () => {
    // Hacker News: a black letter on orange.
    const [low, high] = toneRange(points(["#ff6600", 88], ["#000000", 11], ["#ffffff", 1], ["#ffffff", 20, 90]))!;
    expect([low, high]).toEqual([0, 0.5].map((n) => (n ? expect.closeTo(light("#ff6600"), 1) : 0)));
    expect(toneRange(points(["#ffffff", 9, 0]))).toBeNull();
  });

  it("is stretched to the whole of it, from black to white", () => {
    for (const [dark, pale] of [
      ["#000000", "#ff6600"],
      ["#ff4500", "#ffffff"],
      ["#212121", "#0ccaff"],
      ["#18bcf2", "#ffffff"],
    ]) {
      const by = stretch([light(dark), light(pale)]);
      expect(through(by, light(dark)), dark).toBeCloseTo(0, 1);
      expect(through(by, light(pale)), pale).toBeCloseTo(1, 1);
    }
  });

  it("leaves one of about one color be, and doesn't make much of a small difference", () => {
    expect(stretch([0.5, 0.55])).toBeUndefined();
    expect(stretch([0, 1])).toBeUndefined();
    const by = stretch([0.4, 0.55]);
    const [a, b] = [through(by, 0.4), through(by, 0.55)];
    expect(b - a).toBeCloseTo(0.39, 1);
    expect((a + b) / 2).toBeCloseTo(0.475, 1);
  });
});
