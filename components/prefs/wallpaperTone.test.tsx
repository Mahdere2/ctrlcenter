import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyAll } from "./themeApply";
import { knownTone, measureTone, WALLPAPER_TONE_KEY } from "./wallpaperTone";

// The picture a wallpaper's address answers with here: one color all over.
let shade = [255, 255, 255, 255];
const asked: string[] = [];
class FakeImage {
  naturalWidth = 1600;
  naturalHeight = 900;
  set src(v: string) {
    asked.push(v);
  }
  decode() {
    return asked[asked.length - 1].includes("missing") ? Promise.reject(new Error("404")) : Promise.resolve();
  }
}
const cover = (src: string) => ({ src, blur: 0, dim: 0, fit: "cover" as const });
const settled = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  asked.length = 0;
  shade = [255, 255, 255, 255];
  localStorage.clear();
  vi.stubGlobal("Image", FakeImage);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({
    drawImage: () => {},
    getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: Array.from({ length: w * h }, () => shade).flat() }),
  })) as never);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("how bright a wallpaper is (#1367)", () => {
  it("looks once, and remembers it in this browser", async () => {
    const wall = cover("/uploads/once.jpg");
    expect(knownTone(wall)).toBeNull();
    const [first, second] = await Promise.all([measureTone(wall), measureTone(wall)]);
    expect(first).toEqual(Array(4).fill("#ffffffff"));
    expect(second).toBe(first);
    expect(asked).toEqual([wall.src]);
    expect(JSON.parse(localStorage.getItem(WALLPAPER_TONE_KEY)!)).toEqual({ [wall.src]: first });
    expect(knownTone(wall)).toEqual(first);
  });

  it("never asks another site for its picture again", async () => {
    for (const src of ["https://example.com/sea.jpg", "//example.com/sea.jpg"]) expect(await measureTone(cover(src))).toBeNull();
    expect(asked).toEqual([]);
  });

  it("says nothing of a picture that can't be loaded", async () => {
    expect(await measureTone(cover("/uploads/missing.jpg"))).toBeNull();
    expect(knownTone(cover("/uploads/missing.jpg"))).toBeNull();
  });

  it("asks once for a picture that can't be loaded, however often the page is painted", async () => {
    for (let i = 0; i < 5; i++) await measureTone(cover("/uploads/missing-too.jpg"));
    expect(asked).toEqual(["/uploads/missing-too.jpg"]);
  });

  it("looks again at a stored answer it can't read", async () => {
    const wall = cover("/uploads/odd.jpg");
    for (const odd of [["x"], ["#fff", "#fff", "#fff", "#fff"], "x", 4]) {
      localStorage.setItem(WALLPAPER_TONE_KEY, JSON.stringify({ [wall.src]: odd }));
      expect(knownTone(wall)).toBeNull();
    }
  });

  it("keeps a picture's tiles apart from the same picture over the whole page", async () => {
    const wall = cover("/uploads/both.jpg");
    await measureTone(wall);
    expect(knownTone(wall)).not.toBeNull();
    expect(knownTone({ ...wall, fit: "tile" })).toBeNull();
    await measureTone({ ...wall, fit: "tile" });
    expect(Object.keys(JSON.parse(localStorage.getItem(WALLPAPER_TONE_KEY)!))).toEqual([wall.src, `${wall.src} tile`]);
  });

  it("keeps the last twelve", async () => {
    for (let i = 0; i < 14; i++) await measureTone(cover(`/uploads/many-${i}.jpg`));
    expect(Object.keys(JSON.parse(localStorage.getItem(WALLPAPER_TONE_KEY)!))).toEqual(Array.from({ length: 12 }, (_, i) => `/uploads/many-${i + 2}.jpg`));
  });

  it("draws the page again once it has looked, if the picture's still up", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const lit = () => document.documentElement.style.getPropertyValue("--wall-lit");
    const look = (src: string) => applyAll({ theme: "dark", look: null, accentOverride: { dark: null, light: null }, defaultAccent: { from: "#a78bfa", to: "#22d3ee" }, wallpaper: cover(src) });
    shade = [4, 6, 14, 255];
    look("/uploads/night.jpg");
    // As if it were the brightest there is, until it knows.
    expect(Number(lit())).toBeGreaterThan(0.5);
    await settled();
    expect(lit()).toBe("0");
    // Another took its place while the page looked.
    shade = [255, 255, 255, 255];
    look("/uploads/first.jpg");
    look("/uploads/night.jpg");
    await settled();
    expect(lit()).toBe("0");
  });
});
