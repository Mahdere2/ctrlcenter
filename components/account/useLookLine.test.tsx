import { beforeEach, describe, expect, it } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { PrefsProvider, type DefaultTheme } from "@/components/PrefsProvider";
import { BASE_THEMES, THEME_PACKS, packKey, type VisitorTheming } from "@/lib/theme";
import { useLookLine } from "./useLookLine";

const [stock] = THEME_PACKS;
const bloom = THEME_PACKS.find((p) => p.name === "Bloom")!;
const site: DefaultTheme = {
  mode: "dark",
  design: stock.design,
  scene: stock.scene,
  font: "jakarta",
  accentFrom: stock.dark.accentFrom,
  accentTo: stock.dark.accentTo,
  accentFromLight: stock.light.accentFrom,
  accentToLight: stock.light.accentTo,
  background: stock.dark.background,
  foreground: stock.dark.foreground,
  backgroundLight: stock.light.background,
  foregroundLight: stock.light.foreground,
};

// The line for a browser that holds these, each key without its prefix.
const line = async (values: Record<string, unknown>, { policy = "all" as VisitorTheming, dt = {} as Partial<DefaultTheme> } = {}) => {
  cleanup();
  localStorage.clear();
  for (const [k, v] of Object.entries(values)) localStorage.setItem(`ctrlcenter:${k}`, typeof v === "string" ? v : JSON.stringify(v));
  const wrapper = ({ children }: { children: ReactNode }) => (
    <PrefsProvider
      defaults={{ timezone: "UTC", latitude: 0, longitude: 0, units: "metric" }}
      weatherEnabled={false}
      defaultTheme={{ ...site, ...dt }}
      visitorTheming={policy}
      packs={THEME_PACKS}
    >
      {children}
    </PrefsProvider>
  );
  const { result } = renderHook(() => useLookLine(THEME_PACKS), { wrapper });
  await waitFor(() => expect(result.current).not.toBe(""));
  return result.current;
};

const mono = BASE_THEMES[0];
const harbor = { dark: { ...mono.dark, background: "#101820" }, light: { ...mono.light, background: "#f0f4f8" } };
const saved = (over: Record<string, unknown> = {}) => ({
  id: "t1",
  name: "Harbor",
  dark: stock.dark,
  light: stock.light,
  design: stock.design,
  scene: stock.scene,
  font: "jakarta",
  designLight: stock.design,
  sceneLight: stock.scene,
  fontLight: "jakarta",
  ...over,
});

describe("My account's line about the look (#637)", () => {
  beforeEach(() => {
    window.matchMedia = ((query: string) =>
      ({ matches: true, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;
  });

  it("says it's the site's when nothing is chosen, and the mode only when that was", async () => {
    expect(await line({})).toBe("The site's theme");
    expect(await line({ theme: "light" })).toBe("The site's theme, light");
    expect(await line({ theme: "system" })).toBe("The site's theme, following the device");
    expect(await line({ activeTheme: "{", font: "[]" })).toBe("The site's theme");
  });

  it("names a site theme worn in the mode it shows", async () => {
    const worn = {
      activeTheme: { dark: bloom.dark, light: stock.light },
      design: { dark: bloom.design, light: null },
      scene: { dark: bloom.scene, light: null },
      icons: { dark: bloom.icons, light: null },
    };
    expect(await line({ ...worn, theme: "dark" })).toBe("Bloom, dark");
    expect(await line({ ...worn, theme: "light" })).toBe("The site's theme, light");
    // Its colors under another scene are no longer Bloom.
    expect(await line({ ...worn, scene: { dark: "aurora", light: null } })).toBe(`${stock.name} with changes`);
  });

  // #1381: put on in 3.8, which kept every part of the look and not whose it
  // was, Bloom stayed as it had been when it was given another card. It read
  // as "Your own look", with no way to the new one.
  it("names a theme put on before it was given another card, by its colors", async () => {
    const both = (v: unknown) => ({ dark: v, light: v });
    const was = {
      activeTheme: { dark: bloom.dark, light: bloom.light },
      design: both("aero"),
      scene: both(bloom.scene),
      tune: both("none"),
      status: both("none"),
      wallpaper: both({ src: "" }),
      theme: "light",
    };
    expect(await line(was)).toBe("Bloom as it was before 3.9, light");
    // In a palette's, by the card and scene it had: those say nothing of the
    // theme they're on.
    const { dark, light } = BASE_THEMES.find((p) => p.name === "Pewter")!;
    expect(await line({ ...was, activeTheme: { dark, light } })).toBe("Bloom from before 3.9 in Pewter colors, light");
    expect(await line({ ...was, activeTheme: { dark, light }, scene: both("rain") })).toBe("Your own look, light");
  });

  // #937: a palette over a theme read as a look no theme holds.
  it("names the theme and the palette it's in", async () => {
    const { dark, light } = BASE_THEMES.find((p) => p.name === "Fjord")!;
    const worn = { activeTheme: { dark, light }, theme: "dark" };
    expect(await line(worn)).toBe(`${stock.name} in Fjord colors, dark`);
    expect(await line(worn, { dt: { accentFrom: "#112233" } })).toBe("The site's look in Fjord colors, dark");
    expect(await line({ ...worn, design: { dark: bloom.design, light: null }, scene: { dark: bloom.scene, light: null }, icons: { dark: bloom.icons, light: null } })).toBe("Bloom in Fjord colors, dark");
    expect(await line({ ...worn, scene: { dark: "aurora", light: null }, design: { dark: bloom.design, light: null } })).toBe(`${stock.name} with changes, dark`);
  });

  // #823: with only a font chosen it said the site's theme, and a theme of
  // your own that differs by its font went by the name of the one under it.
  it("goes by the font too", async () => {
    expect(await line({ font: { dark: "lora", light: null } })).toBe(`${stock.name} with changes`);
    const lora = saved({ name: "My Lora", font: "lora", fontLight: "lora" });
    const worn = { activeTheme: { dark: stock.dark, light: stock.light }, font: { dark: "lora", light: "lora" } };
    expect(await line({ ...worn, themes: [lora] })).toBe("My Lora");
    expect(await line({ ...worn, themes: [lora], heading: { dark: "bebas", light: null } })).toBe(`${stock.name} with changes`);
  });

  // #1289: a theme without fonts is worn in the site's own, not in the
  // ones the site's default theme brought, and is known by them.
  it("knows a theme without fonts by the site's own, under a default theme with some", async () => {
    const dt = { font: "lora", headingFont: "playfair", typography: { textSize: "large" }, own: { font: "jakarta" } } as const;
    const worn = {
      activeTheme: { dark: stock.dark, light: stock.light },
      font: { dark: "jakarta", light: "jakarta" },
      heading: { dark: "body", light: "body" },
      typography: { dark: "none", light: "none" },
    };
    expect(await line(worn, { dt })).toBe(stock.name);
    // In another font it's a look of its own.
    expect(await line({ ...worn, font: { dark: "rubik", light: "rubik" } }, { dt })).toBe("Your own look");
  });

  // #824: and by how the type is set, each part of it.
  it("goes by the text size, the headings and the number font too", async () => {
    for (const part of [{ textSize: "large" }, { headingWeight: "bold" }, { headingSpacing: "wide" }, { headingCase: "smallcaps" }, { numberFont: "jetbrains" }]) {
      expect(await line({ typography: { dark: part, light: null } })).toBe(`${stock.name} with changes`);
    }
    // Standard over the site's is a choice as well: the stock theme's look
    // where the site's is standard too, and your own where it isn't.
    expect(await line({ typography: { dark: "none", light: null } })).toBe(stock.name);
    expect(await line({ typography: { dark: "none", light: null } }, { dt: { typography: { textSize: "large" } } })).toBe(`${stock.name} with changes`);
    const large = saved({ name: "My Large", typography: { textSize: "large", numberFont: "jetbrains" } });
    const worn = { activeTheme: { dark: stock.dark, light: stock.light }, typography: { dark: { textSize: "large", numberFont: "jetbrains" }, light: null } };
    expect(await line({ ...worn, themes: [large] })).toBe("My Large");
    expect(await line({ ...worn, themes: [large], typography: { dark: { textSize: "large" }, light: null } })).toBe(`${stock.name} with changes`);
    // A site theme's own are part of wearing it.
    const set = { ...bloom, typography: { headingCase: "smallcaps" as const } };
    const bloomed = {
      activeTheme: { dark: bloom.dark, light: stock.light },
      design: { dark: bloom.design, light: null },
      scene: { dark: bloom.scene, light: null },
      icons: { dark: bloom.icons, light: null },
    };
    const lineWith = async (values: Record<string, unknown>) => {
      cleanup();
      localStorage.clear();
      for (const [k, v] of Object.entries(values)) localStorage.setItem(`ctrlcenter:${k}`, JSON.stringify(v));
      const wrapper = ({ children }: { children: ReactNode }) => (
        <PrefsProvider defaults={{ timezone: "UTC", latitude: 0, longitude: 0, units: "metric" }} weatherEnabled={false} defaultTheme={site} packs={[stock, set]}>
          {children}
        </PrefsProvider>
      );
      const { result } = renderHook(() => useLookLine([stock, set]), { wrapper });
      await waitFor(() => expect(result.current).not.toBe(""));
      return result.current;
    };
    expect(await lineWith(bloomed)).toBe(`${stock.name} with changes`);
    expect(await lineWith({ ...bloomed, typography: { dark: { headingCase: "smallcaps" }, light: null } })).toBe("Bloom");
  });

  it("names a theme of your own kept in another browser (#1051), until the look is changed", async () => {
    const carried = { activeTheme: { ...harbor, names: { dark: "Harbor", light: "Harbor" } } };
    expect(await line(carried)).toBe("Harbor");
    expect(await line({ activeTheme: { ...harbor, names: { light: "Harbor" } } })).toBe(`${stock.name} with changes`);
    // One of that name kept here is named by matching it.
    expect(await line({ ...carried, themes: [saved()] })).toBe("Harbor with changes");
  });

  it("follows what the site lets visitors change", async () => {
    const values = { theme: "light", font: { dark: "lora", light: "lora" }, pack: { dark: packKey(bloom), light: packKey(bloom) } };
    expect(await line(values)).toBe(`${stock.name} with changes, light`);
    expect(await line(values, { policy: "packs" })).toBe("Bloom, light");
    expect(await line(values, { policy: "none" })).toBe("The site's theme");
    // A font this release doesn't have isn't worn.
    expect(await line({ font: { dark: "nosuchfont", light: null } })).toBe("The site's theme");
  });
});
