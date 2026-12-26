// Looks at a wallpaper once per browser and remembers how bright and how dark
// it gets (lib/wallpaper-tone.ts, #1367), so the no-flash script has it from
// then on (lib/theme-paint.ts readStored). Nothing is asked of anyone: the
// picture is the page's own, out of the browser's cache.
import type { Wallpaper } from "@/lib/theme";
import { toneOf, type WallpaperTone } from "@/lib/wallpaper-tone";

export const WALLPAPER_TONE_KEY = "ctrlcenter:wallpaper-tone";
const KEPT = 12;
// The copy's width, for a picture as wide as the page and for a tile's.
const ACROSS = 128;
// How far a card's frost runs, in the page's pixels, and how wide a page is
// taken to be.
const FROST = 45;
const PAGE = 1440;

// What this page has found, null for a picture it couldn't load, and what it's
// looking at.
const found = new Map<string, WallpaperTone | null>();
const looking = new Map<string, Promise<WallpaperTone | null>>();

// As the no-flash script looks it up. A tile's is its own: it's drawn at its
// own size, so the frost runs less of it together.
const keyOf = ({ src, fit }: Wallpaper) => src + (fit === "tile" ? " tile" : "");

function stored(): Record<string, WallpaperTone> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(WALLPAPER_TONE_KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, WallpaperTone>) : {};
  } catch {
    return {};
  }
}

export function knownTone(wallpaper: Wallpaper): WallpaperTone | null {
  const key = keyOf(wallpaper);
  const tone = found.get(key) ?? stored()[key];
  return Array.isArray(tone) && tone.length === 4 && tone.every((t) => /^#[0-9a-f]{8}$/.test(String(t))) ? tone : null;
}

function keep(key: string, tone: WallpaperTone): void {
  found.set(key, tone);
  try {
    const rest = Object.entries(stored()).filter(([k]) => k !== key);
    localStorage.setItem(WALLPAPER_TONE_KEY, JSON.stringify(Object.fromEntries([...rest, [key, tone]].slice(-KEPT))));
  } catch {
    // It's looked at again next time.
  }
}

// Null for one that can't be: a picture on another site, which a page may
// show but not read. Asking that site to allow it would tell it this one's
// address, which it isn't told now.
export function measureTone(wallpaper: Wallpaper): Promise<WallpaperTone | null> {
  const { src, fit } = wallpaper;
  const key = keyOf(wallpaper);
  if (!src.startsWith("/") || src.startsWith("//") || found.get(key) === null) return Promise.resolve(null);
  const already = looking.get(key);
  if (already) return already;
  const look = (async () => {
    try {
      const img = new Image();
      img.src = src;
      await img.decode();
      const [w, h] = [img.naturalWidth, img.naturalHeight];
      if (!w || !h) return null;
      const across = fit === "tile" ? Math.min(ACROSS, w) : ACROSS;
      const down = Math.max(1, Math.min(4 * ACROSS, Math.round((h / w) * across)));
      const canvas = document.createElement("canvas");
      canvas.width = across;
      canvas.height = down;
      const g = canvas.getContext("2d", { willReadFrequently: true });
      if (!g) return null;
      g.imageSmoothingQuality = "high";
      g.drawImage(img, 0, 0, across, down);
      const block = Math.max(1, Math.round((FROST * across) / (fit === "tile" ? w : PAGE)));
      const tone = toneOf(g.getImageData(0, 0, across, down).data, across, down, block);
      keep(key, tone);
      return tone;
    } catch {
      // Not asked for again by this page, which paints on every change.
      found.set(key, null);
      return null;
    } finally {
      looking.delete(key);
    }
  })();
  looking.set(key, look);
  return look;
}
