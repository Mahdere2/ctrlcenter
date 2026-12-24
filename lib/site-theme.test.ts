import { describe, expect, it } from "vitest";
import { settingsSchema } from "./schema";
import { THEME_PACKS, packKey } from "./theme";
import { siteThemeKey } from "./site-theme";

describe("the site's own theme (#937)", () => {
  const theme = settingsSchema.parse({}).theme;
  const mariana = THEME_PACKS.find((p) => p.name === "Mariana")!;
  const renamed = THEME_PACKS.map((p) => (p === THEME_PACKS[0] ? { ...p, key: "k1", name: "House", builtin: "Default" } : p));

  it("is the one chosen, Default on a new install, and none for a look of the admin's own", () => {
    expect(siteThemeKey({ ...theme, preset: "Mariana" }, THEME_PACKS)).toBe(packKey(mariana));
    expect(siteThemeKey(theme, THEME_PACKS)).toBe("Default");
    expect(siteThemeKey(theme, renamed)).toBe("k1");
    expect(siteThemeKey({ ...theme, accentFrom: "#112233" }, THEME_PACKS)).toBeUndefined();
    // Default, changed by the admin since: not what the site wears.
    expect(siteThemeKey(theme, THEME_PACKS.map((p) => (p === THEME_PACKS[0] ? { ...p, key: "k1", builtin: "Default", scene: "none" as const } : p)))).toBeUndefined();
    // One that's gone, or that visitors aren't offered.
    expect(siteThemeKey({ ...theme, preset: "Gone" }, THEME_PACKS)).toBeUndefined();
  });
});
