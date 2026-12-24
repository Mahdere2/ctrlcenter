import { describe, expect, it } from "vitest";
import { settingsSchema } from "./schema";
import { BASE_THEMES, THEME_PACKS, packKey, type ThemePack } from "./theme";
import { followGallery, galleryPacks, siteThemeKey, withDefaultTheme, withLightTheme } from "./site-theme";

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

// #587, #937: an edit to a theme the site wears is the site's too.
describe("the site's copy of its theme", () => {
  const theme = settingsSchema.parse({}).theme;
  const named = (name: string) => THEME_PACKS.find((p) => p.name === name)!;
  const fjord = BASE_THEMES.find((p) => p.name === "Fjord")!;
  const ink = BASE_THEMES.find((p) => p.name === "Ink")!;
  const edited = (name: string, patch: Partial<ThemePack>) => THEME_PACKS.map((p) => (p.name === name ? { ...p, ...patch } : p));
  const colors = (t: typeof theme) => [
    { background: t.background, foreground: t.foreground, accentFrom: t.accentFrom, accentTo: t.accentTo },
    { background: t.backgroundLight, foreground: t.foregroundLight, accentFrom: t.accentFromLight ?? t.accentFrom, accentTo: t.accentToLight ?? t.accentTo },
  ];

  it("takes a palette's colors whole, light mode's accent too", () => {
    let site = withDefaultTheme(theme, named("Bloom"), THEME_PACKS);
    let was: ThemePack[] = THEME_PACKS;
    for (const { dark, light } of [fjord, ink, fjord]) {
      const now = edited("Bloom", { dark, light });
      site = followGallery(site, was, now);
      expect(colors(site)).toEqual([dark, light]);
      was = now;
    }
  });

  it("gets the light accent an edit before this left behind", () => {
    const old = edited("Bloom", { dark: fjord.dark, light: fjord.light });
    const site = { ...withDefaultTheme(theme, named("Bloom"), THEME_PACKS), ...withDefaultTheme(theme, old.find((p) => p.name === "Bloom")!, old), accentFromLight: named("Bloom").light.accentFrom, accentToLight: named("Bloom").light.accentTo };
    const next = followGallery(site, old, old.map((p) => (p.name === "Bloom" ? { ...p, design: "flat" as const } : p)));
    expect(next.design).toBe("flat");
    expect(colors(next)[1]).toEqual(fjord.light);
  });

  it("keeps what was set differently on Site look", () => {
    const site = { ...withDefaultTheme(theme, named("Bloom"), THEME_PACKS), wallpaper: { src: "/backgrounds/linen.svg", blur: 0, dim: 0, fit: "tile" as const } };
    const next = followGallery(site, THEME_PACKS, edited("Bloom", { scene: "none", wallpaper: { src: "/backgrounds/felt.svg", blur: 0, dim: 0, fit: "tile" } }));
    expect(next.scene).toBe("none");
    expect(next.wallpaper).toEqual(site.wallpaper);
  });

  it("follows the theme light mode has of its own", () => {
    const site = withLightTheme(withDefaultTheme(theme, named("Bloom"), THEME_PACKS), named("Mariana"), THEME_PACKS);
    const next = followGallery(site, THEME_PACKS, edited("Mariana", { dark: fjord.dark, light: fjord.light }));
    expect(colors(next)).toEqual([named("Bloom").dark, fjord.light]);
    // And the default's edits leave light mode be.
    expect(colors(followGallery(site, THEME_PACKS, edited("Bloom", { dark: ink.dark, light: ink.light })))).toEqual([ink.dark, named("Mariana").light]);
  });

  it("is Default's on a new install, once that's edited", () => {
    const next = followGallery(theme, galleryPacks([]), edited("Default", { dark: fjord.dark, light: fjord.light }));
    expect(colors(next)).toEqual([fjord.dark, fjord.light]);
    expect(next.preset).toBe("Default");
    // A look of the admin's own isn't.
    const own = { ...theme, accentFrom: "#112233" };
    expect(followGallery(own, THEME_PACKS, edited("Default", { dark: fjord.dark }))).toBe(own);
  });

  // The review of #937: with a light mode look, a new install's Default went
  // by no name, and neither theme's edits reached the site.
  it("is Default's still, and light mode's own, where a new install has a light mode look", () => {
    const site = { ...withLightTheme(theme, named("Mariana"), THEME_PACKS), sceneIntensityLight: 40 };
    expect(siteThemeKey(site, THEME_PACKS)).toBe("Default");
    const lit = followGallery(site, THEME_PACKS, edited("Mariana", { dark: fjord.dark, light: fjord.light }));
    expect(colors(lit)).toEqual([colors(site)[0], fjord.light]);
    const next = followGallery(site, THEME_PACKS, edited("Default", { dark: ink.dark, light: ink.light }));
    expect(colors(next)).toEqual([ink.dark, named("Mariana").light]);
    expect(next).toMatchObject({ preset: "Default", presetLight: site.presetLight, sceneLight: site.sceneLight, sceneIntensityLight: 40 });
    // Its fonts, type and density stay with it too: the admin's own over the
    // light theme's, and what it shared with dark mode when that gets another.
    const set = { ...withLightTheme(theme, named("Ledger"), THEME_PACKS), fontLight: "inter" as const, densityLight: "spacious" as const };
    const typed = followGallery(set, THEME_PACKS, edited("Default", { dark: ink.dark, font: "plex", headingFont: "plex", density: "compact" }));
    expect(typed).toMatchObject({ fontLight: "inter", densityLight: "spacious", typographyLight: set.typographyLight, font: "plex", density: "compact" });
    expect(typed.headingFontLight ?? typed.fontLight).toBe(set.headingFontLight ?? "inter");
    const shared = followGallery(site, THEME_PACKS, edited("Default", { font: "plex", density: "compact" }));
    expect(shared).toMatchObject({ font: "plex", fontLight: site.fontLight ?? site.font, density: "compact", densityLight: "comfortable" });
    // Back to the default's own light look, it's a new install's again.
    expect(siteThemeKey(withLightTheme(site, undefined, THEME_PACKS), THEME_PACKS)).toBe("Default");
    // Beside a look of the admin's own too, which goes by no name.
    const own = withLightTheme({ ...theme, accentFrom: "#112233" }, named("Mariana"), THEME_PACKS);
    expect(siteThemeKey(own, THEME_PACKS)).toBeUndefined();
    expect(colors(followGallery(own, THEME_PACKS, edited("Mariana", { light: fjord.light })))[1]).toEqual(fjord.light);
  });

  it("is as it was when another theme changes, or none does", () => {
    const site = withDefaultTheme(theme, named("Bloom"), THEME_PACKS);
    expect(followGallery(site, THEME_PACKS, edited("Mariana", { scene: "none" }))).toBe(site);
    expect(followGallery(site, THEME_PACKS, [...THEME_PACKS].reverse())).toBe(site);
    expect(followGallery(site, THEME_PACKS, THEME_PACKS.filter((p) => p.name !== "Bloom"))).toBe(site);
    expect(followGallery(theme, THEME_PACKS, THEME_PACKS)).toBe(theme);
  });
});
