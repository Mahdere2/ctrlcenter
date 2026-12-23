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
    };
    expect(await line({ ...worn, theme: "dark" })).toBe("Bloom, dark");
    expect(await line({ ...worn, theme: "light" })).toBe("The site's theme, light");
    // Its colors under another scene are no longer Bloom.
    expect(await line({ ...worn, scene: { dark: "aurora", light: null } })).toBe("Your own look");
  });

  // #823: with only a font chosen it said the site's theme, and a theme of
  // your own that differs by its font went by the name of the one under it.
  it("goes by the font too", async () => {
    expect(await line({ font: { dark: "lora", light: null } })).toBe("Your own look");
    const lora = saved({ name: "My Lora", font: "lora", fontLight: "lora" });
    const worn = { activeTheme: { dark: stock.dark, light: stock.light }, font: { dark: "lora", light: "lora" } };
    expect(await line({ ...worn, themes: [lora] })).toBe("My Lora");
    expect(await line({ ...worn, themes: [lora], heading: { dark: "bebas", light: null } })).toBe("Your own look");
  });

  it("names a theme of your own kept in another browser (#1051), until the look is changed", async () => {
    const carried = { activeTheme: { ...harbor, names: { dark: "Harbor", light: "Harbor" } } };
    expect(await line(carried)).toBe("Harbor");
    expect(await line({ activeTheme: { ...harbor, names: { light: "Harbor" } } })).toBe("Your own look");
    // One of that name kept here is named by matching it.
    expect(await line({ ...carried, themes: [saved()] })).toBe("Your own look");
  });

  it("follows what the site lets visitors change", async () => {
    const values = { theme: "light", font: { dark: "lora", light: "lora" }, pack: { dark: packKey(bloom), light: packKey(bloom) } };
    expect(await line(values)).toBe("Your own look, light");
    expect(await line(values, { policy: "packs" })).toBe("Bloom, light");
    expect(await line(values, { policy: "none" })).toBe("The site's theme");
    // A font this release doesn't have isn't worn.
    expect(await line({ font: { dark: "nosuchfont", light: null } })).toBe("The site's theme");
  });
});
