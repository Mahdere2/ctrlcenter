import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadDesign,
  saveDesign,
  loadScene,
  saveScene,
  loadFont,
  saveFont,
  loadThemes,
  saveThemes,
  sanitizeCustomTheme,
  parseThemesExport,
  newThemeId,
  loadFavorites,
  saveFavorites,
  loadAccentOverride,
  saveAccentOverride,
  loadTune,
  saveTune,
  loadSceneFx,
  saveSceneFx,
  loadStatusColors,
  saveStatusColors,
  loadIcons,
  saveIcons,
  loadAlong,
  loadTypography,
  saveTypography,
  TYPOGRAPHY_KEY,
  TUNE_KEY,
  SCENE_FX_KEY,
  STATUS_KEY,
  ICONS_KEY,
  THEMES_KEY,
  DESIGN_KEY,
  FAVORITES_KEY,
  ACCENT_KEY,
  type CustomTheme,
} from "@/lib/prefs";

// Minimal localStorage stub so the window-gated load/save helpers run under the
// node test environment.
class MemStore {
  private m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.has(k) ? (this.m.get(k) as string) : null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, String(v));
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  raw(k: string): string | null {
    return this.getItem(k);
  }
}

let store: MemStore;

beforeEach(() => {
  store = new MemStore();
  (globalThis as unknown as { window: unknown }).window = { localStorage: store };
});

afterEach(() => {
  delete (globalThis as unknown as { window?: unknown }).window;
});

describe("per-mode design/scene/font storage", () => {
  it("round-trips an independent dark/light pair", () => {
    saveDesign({ dark: "flat", light: "paper" });
    expect(loadDesign()).toEqual({ dark: "flat", light: "paper" });

    saveScene({ dark: "grid", light: "waves" });
    expect(loadScene()).toEqual({ dark: "grid", light: "waves" });

    saveFont({ dark: "jetbrains", light: "lora" });
    expect(loadFont()).toEqual({ dark: "jetbrains", light: "lora" });
  });

  it("ignores a 1.x bare-string value (#305)", () => {
    // Saved before modes were independent: a single unquoted id. No longer
    // read; both modes fall back to the site default.
    store.setItem(DESIGN_KEY, "bold");
    expect(loadDesign()).toEqual({ dark: null, light: null });
  });

  it("drops invalid ids per mode", () => {
    store.setItem(DESIGN_KEY, JSON.stringify({ dark: "nope", light: "cyber" }));
    expect(loadDesign()).toEqual({ dark: null, light: "cyber" });
  });

  it("saving null clears the key", () => {
    saveDesign({ dark: "flat", light: "paper" });
    saveDesign(null);
    expect(store.raw(DESIGN_KEY)).toBeNull();
    expect(loadDesign()).toEqual({ dark: null, light: null });
  });

  it("saving an all-null pair clears the key", () => {
    saveDesign({ dark: null, light: null });
    expect(store.raw(DESIGN_KEY)).toBeNull();
  });
});

describe("accent override storage", () => {
  const violet = { from: "#a78bfa", to: "#22d3ee" };
  const rose = { from: "#e11d48", to: "#db2777" };

  it("round-trips independent per-mode overrides", () => {
    saveAccentOverride({ dark: violet, light: rose });
    expect(loadAccentOverride()).toEqual({ dark: violet, light: rose });
  });

  it("keeps a one-sided override with the other mode null", () => {
    saveAccentOverride({ dark: violet, light: null });
    expect(loadAccentOverride()).toEqual({ dark: violet, light: null });
  });

  it("reads a legacy flat {from,to} as an override for both modes", () => {
    // Saved before accents were per-mode.
    store.setItem(ACCENT_KEY, JSON.stringify(violet));
    expect(loadAccentOverride()).toEqual({ dark: violet, light: violet });
  });

  it("drops malformed colors per mode and junk entirely", () => {
    store.setItem(
      ACCENT_KEY,
      JSON.stringify({ dark: { from: "red", to: "#22d3ee" }, light: rose })
    );
    expect(loadAccentOverride()).toEqual({ dark: null, light: rose });
    store.setItem(ACCENT_KEY, JSON.stringify(["nope"]));
    expect(loadAccentOverride()).toEqual({ dark: null, light: null });
  });

  it("saving null or an all-null pair clears the key", () => {
    saveAccentOverride({ dark: violet, light: rose });
    saveAccentOverride(null);
    expect(store.raw(ACCENT_KEY)).toBeNull();
    saveAccentOverride({ dark: violet, light: rose });
    saveAccentOverride({ dark: null, light: null });
    expect(store.raw(ACCENT_KEY)).toBeNull();
  });
});

describe("tune, scene effects and status storage with an explicit none (#395)", () => {
  const tune = { radius: 50, border: 100, blur: 100, shadow: 100, fill: 100, glow: 100 };
  const fx = { intensity: 60, motion: "calm" as const };
  const status = { up: "#00ff00", down: "#ff0000", warning: "#ffaa00", info: "#00aaff" };

  it("round-trips a value in one mode and \"none\" in the other", () => {
    saveTune({ dark: "none", light: tune });
    expect(loadTune()).toEqual({ dark: "none", light: tune });
    saveSceneFx({ dark: fx, light: "none" });
    expect(loadSceneFx()).toEqual({ dark: fx, light: "none" });
    saveStatusColors({ dark: "none", light: status });
    expect(loadStatusColors()).toEqual({ dark: "none", light: status });
  });

  it("stores the sentinel as the string the no-flash script reads", () => {
    saveTune({ dark: "none", light: null });
    expect(JSON.parse(store.raw(TUNE_KEY)!)).toEqual({ dark: "none", light: null });
    saveSceneFx({ dark: "none", light: null });
    expect(JSON.parse(store.raw(SCENE_FX_KEY)!)).toEqual({ dark: "none", light: null });
    saveStatusColors({ dark: "none", light: null });
    expect(JSON.parse(store.raw(STATUS_KEY)!)).toEqual({ dark: "none", light: null });
  });

  it("drops junk per mode, and an all-null pair clears the key", () => {
    store.setItem(TUNE_KEY, JSON.stringify({ dark: "nope", light: tune }));
    expect(loadTune()).toEqual({ dark: null, light: tune });
    store.setItem(STATUS_KEY, JSON.stringify({ dark: "none", light: { up: "#00ff00" } }));
    expect(loadStatusColors()).toEqual({ dark: "none", light: null });
    saveTune({ dark: null, light: null });
    expect(store.raw(TUNE_KEY)).toBeNull();
  });
});

// What the safe status colors and the icons, which go on both modes with one
// press, took the place of: beside them, where an older version reads the
// parts as before.
describe("what a press on both looks took the place of (#1353)", () => {
  const status = { up: "#004400", down: "#440000", warning: "#444400", info: "#000044" };

  it("is kept beside the part, a mode at a time", () => {
    saveStatusColors({ dark: status, light: status }, { dark: "none", light: null });
    saveIcons({ dark: { shape: "circle" }, light: { shape: "circle" } }, { dark: undefined, light: "none" });
    expect(loadAlong()).toEqual({ status: { dark: "none", light: null }, icons: { light: "none" } });
    expect(loadStatusColors()).toEqual({ dark: status, light: status });
    expect(JSON.parse(store.raw(STATUS_KEY)!)).toMatchObject({ dark: status, light: status });
    expect(loadIcons()).toEqual({ dark: { shape: "circle" }, light: { shape: "circle" } });
  });

  it("goes with the part, and drops what it can't read", () => {
    saveStatusColors({ dark: status, light: null }, { dark: status });
    // As a version from before this was kept writes it.
    saveStatusColors({ dark: "none", light: null });
    expect(loadAlong().status).toEqual({});
    saveIcons({ dark: null, light: null }, { dark: null, light: null });
    expect(store.raw(ICONS_KEY)).toBeNull();
    for (const before of [3, [], { dark: "blue" }, { dark: 3, light: { up: "red" } }]) {
      store.setItem(STATUS_KEY, JSON.stringify({ dark: status, light: null, before }));
      store.setItem(ICONS_KEY, JSON.stringify({ dark: { shape: "circle" }, light: null, before }));
      expect(loadAlong()).toEqual({ status: {}, icons: {} });
    }
  });
});

describe("type settings storage (#824)", () => {
  it("round-trips a mode's settings, and \"none\" for standard over the site's", () => {
    saveTypography({ dark: { textSize: "large", numberFont: "jetbrains" }, light: "none" });
    expect(loadTypography()).toEqual({ dark: { textSize: "large", numberFont: "jetbrains" }, light: "none" });
    expect(JSON.parse(store.raw(TYPOGRAPHY_KEY)!)).toEqual({ dark: { textSize: "large", numberFont: "jetbrains" }, light: "none" });
  });

  it("reads nothing stored as no choice, in both modes", () => {
    expect(loadTypography()).toEqual({ dark: null, light: null });
  });

  it("drops what it doesn't know, per mode and per part", () => {
    store.setItem(TYPOGRAPHY_KEY, JSON.stringify({ dark: { textSize: "huge", headingWeight: "bold" }, light: { numberFont: "comic" } }));
    // A mode with nothing known in it is a mode set standard, as the
    // no-flash script reads it, not one with no choice made.
    expect(loadTypography()).toEqual({ dark: { headingWeight: "bold" }, light: "none" });
    store.setItem(TYPOGRAPHY_KEY, JSON.stringify({ dark: {}, light: null }));
    expect(loadTypography()).toEqual({ dark: "none", light: null });
    store.setItem(TYPOGRAPHY_KEY, JSON.stringify({ dark: "large", light: 5 }));
    expect(loadTypography()).toEqual({ dark: null, light: null });
    store.setItem(TYPOGRAPHY_KEY, JSON.stringify("large"));
    expect(loadTypography()).toEqual({ dark: null, light: null });
    store.setItem(TYPOGRAPHY_KEY, "{not json");
    expect(loadTypography()).toEqual({ dark: null, light: null });
  });

  it("clears the key for null or an all-null pair", () => {
    saveTypography({ dark: { textSize: "small" }, light: null });
    expect(store.raw(TYPOGRAPHY_KEY)).not.toBeNull();
    saveTypography({ dark: null, light: null });
    expect(store.raw(TYPOGRAPHY_KEY)).toBeNull();
    saveTypography({ dark: "none", light: null });
    saveTypography(null);
    expect(store.raw(TYPOGRAPHY_KEY)).toBeNull();
  });
});

describe("favorites storage", () => {
  it("round-trips the pinned id list in order", () => {
    saveFavorites(["b", "a", "c"]);
    expect(loadFavorites()).toEqual(["b", "a", "c"]);
  });

  it("returns an empty list when unset", () => {
    expect(loadFavorites()).toEqual([]);
  });

  it("ignores non-array or non-string junk", () => {
    store.setItem(FAVORITES_KEY, JSON.stringify({ not: "an array" }));
    expect(loadFavorites()).toEqual([]);
    store.setItem(FAVORITES_KEY, JSON.stringify(["ok", 5, null, "two"]));
    expect(loadFavorites()).toEqual(["ok", "two"]);
  });
});

describe("loadThemes migration", () => {
  it("fills light-mode parts from the dark parts for a pre-independent theme", () => {
    const legacy = {
      id: "t1",
      name: "Old",
      design: "cyber",
      scene: "grid",
      // No font / *Light fields, colors as a flat single set (pre mode-aware).
      background: "#101010",
      foreground: "#fafafa",
      accentFrom: "#ff00ff",
      accentTo: "#00ffff",
    };
    store.setItem(THEMES_KEY, JSON.stringify([legacy]));
    const [t] = loadThemes();
    expect(t.design).toBe("cyber");
    expect(t.designLight).toBe("cyber");
    expect(t.scene).toBe("grid");
    expect(t.sceneLight).toBe("grid");
    // Font absent → defaults, both modes.
    expect(t.font).toBe("jakarta");
    expect(t.fontLight).toBe("jakarta");
    // Flat colors wrapped into both modes.
    expect(t.dark.background).toBe("#101010");
    expect(t.light.background).toBe("#101010");
  });

  it("preserves independent light-mode parts when present", () => {
    const modern = {
      id: "t2",
      name: "New",
      design: "flat",
      scene: "dots",
      font: "inter",
      designLight: "paper",
      sceneLight: "waves",
      fontLight: "lora",
      dark: {
        background: "#000000",
        foreground: "#ffffff",
        accentFrom: "#a78bfa",
        accentTo: "#22d3ee",
      },
      light: {
        background: "#ffffff",
        foreground: "#000000",
        accentFrom: "#a78bfa",
        accentTo: "#22d3ee",
      },
    };
    store.setItem(THEMES_KEY, JSON.stringify([modern]));
    const [t] = loadThemes();
    expect(t.design).toBe("flat");
    expect(t.designLight).toBe("paper");
    expect(t.sceneLight).toBe("waves");
    expect(t.fontLight).toBe("lora");
    expect(t.light.background).toBe("#ffffff");
  });
});

describe("newThemeId", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("mints unique ids", () => {
    expect(newThemeId()).not.toBe(newThemeId());
  });

  it("works without crypto.randomUUID (plain-HTTP insecure context)", () => {
    const real = globalThis.crypto;
    vi.stubGlobal("crypto", {
      getRandomValues: (arr: Uint8Array) => real.getRandomValues(arr),
    });
    const id = newThemeId();
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(newThemeId()).not.toBe(id);
  });
});

describe("saveThemes", () => {
  const theme: CustomTheme = {
    id: "t1",
    name: "Mine",
    design: "flat",
    scene: "dots",
    font: "inter",
    designLight: "paper",
    sceneLight: "waves",
    fontLight: "lora",
    dark: {
      background: "#000000",
      foreground: "#ffffff",
      accentFrom: "#a78bfa",
      accentTo: "#22d3ee",
    },
    light: {
      background: "#ffffff",
      foreground: "#000000",
      accentFrom: "#a78bfa",
      accentTo: "#22d3ee",
    },
  };

  it("reports success when the write lands", () => {
    expect(saveThemes([theme])).toBe(true);
    expect(loadThemes()).toHaveLength(1);
  });

  it("reports failure when storage rejects the write", () => {
    store.setItem = () => {
      throw new Error("quota");
    };
    expect(saveThemes([theme])).toBe(false);
  });
});

// A complete, current-shape saved theme, shared by the sanitize/parse suites.
const validEntry: CustomTheme = {
  id: "abc",
  name: "Mine",
  design: "flat",
  scene: "dots",
  font: "inter",
  designLight: "paper",
  sceneLight: "waves",
  fontLight: "lora",
  dark: {
    background: "#000000",
    foreground: "#ffffff",
    accentFrom: "#a78bfa",
    accentTo: "#22d3ee",
  },
  light: {
    background: "#ffffff",
    foreground: "#000000",
    accentFrom: "#a78bfa",
    accentTo: "#22d3ee",
  },
};

describe("sanitizeCustomTheme", () => {
  it("round-trips a valid entry unchanged", () => {
    expect(sanitizeCustomTheme(validEntry)).toEqual(validEntry);
  });

  it("rejects an entry with malformed colors", () => {
    expect(
      sanitizeCustomTheme({
        ...validEntry,
        dark: { ...validEntry.dark, background: "red" },
      })
    ).toBeNull();
    expect(sanitizeCustomTheme({ name: "no colors" })).toBeNull();
  });

  it("mints an id when the id isn't a string", () => {
    const out = sanitizeCustomTheme({ ...validEntry, id: 42 });
    expect(typeof out?.id).toBe("string");
    expect(out?.id).not.toBe("42");
    // Everything else survives the mint.
    expect(out?.name).toBe("Mine");
  });

  it("keeps a long name whole, and cuts one past 120 characters", () => {
    expect(sanitizeCustomTheme({ ...validEntry, name: "x".repeat(60) })?.name).toBe("x".repeat(60));
    expect(sanitizeCustomTheme({ ...validEntry, name: "x".repeat(600) })?.name).toHaveLength(120);
  });
});

describe("parseThemesExport", () => {
  it("accepts a bare array of themes", () => {
    const out = parseThemesExport([validEntry]);
    expect(out.themes.map((t) => t.name)).toEqual(["Mine"]);
    expect(out.unreadable).toBe(0);
  });

  it("accepts a single theme object", () => {
    expect(parseThemesExport(validEntry).themes).toHaveLength(1);
  });

  it("accepts a { themes: [...] } wrapper", () => {
    expect(parseThemesExport({ themes: [validEntry, validEntry] }).themes).toHaveLength(2);
  });

  it("has no themes for empty wrappers, garbage, and non-objects, nor any to say it left out", () => {
    for (const input of [{ themes: [] }, "nope", null, 42, { colors: "none" }]) expect(parseThemesExport(input)).toEqual({ themes: [], unreadable: 0, unreadableNames: [], cut: [], unnamed: [], missing: {}, fonts: {} });
  });

  it("drops invalid entries but keeps the valid ones, and counts what it dropped", () => {
    const out = parseThemesExport([validEntry, { name: "no colors" }, null]);
    expect([out.themes.length, out.unreadable]).toEqual([1, 2]);
  });

  // #1197: left out of an import of 40, which said it had 38.
  it("takes a theme with no name, or a number for one", () => {
    const { name: _name, ...nameless } = validEntry;
    void _name;
    const out = parseThemesExport([nameless, { ...validEntry, name: null }, { ...validEntry, name: 2024 }]);
    expect(out.themes.map((t) => t.name)).toEqual(["Untitled theme", "Untitled theme", "2024"]);
    expect(out.unreadable).toBe(0);
  });

  it("re-mints every id, so an import can't collide with the saved list", () => {
    const [one] = parseThemesExport([validEntry]).themes;
    expect(one.id).not.toBe(validEntry.id);
    const [a, b] = parseThemesExport([validEntry, validEntry]).themes;
    expect(a.id).not.toBe(b.id);
  });
});
