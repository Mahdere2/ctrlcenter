import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, renderHook, screen, within } from "@testing-library/react";
import { settingsSchema, type Settings } from "@/lib/schema";
import { THEME_PACKS, type ThemePack } from "@/lib/theme";
import { useSettingsDraft } from "./useSettingsDraft";
import GeneralSection from "./GeneralSection";

// The General section's wallpaper fields read the look; a stand-in will do.
vi.mock("@/components/PrefsProvider", async (original) => ({
  ...(await original<typeof import("@/components/PrefsProvider")>()),
  useLookPrefs: () => ({ surfaceIsLight: false }),
}));

// The site default theme's fonts (#471). A pack applied as the default keeps
// the admin's body and heading fonts unless it carries its own, and light
// mode's own fonts are cleared whenever light goes back to following dark.

const plain: ThemePack = { ...THEME_PACKS[0], name: "Plain", font: undefined, headingFont: undefined };
const typeset: ThemePack = { ...THEME_PACKS[0], name: "Typeset", font: "lora", headingFont: "poppins" };

function setup(theme: Partial<Settings["theme"]> = {}) {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
  const base = settingsSchema.parse({});
  const settings = { ...base, theme: { ...base.theme, ...theme } };
  return renderHook(() => useSettingsDraft(settings, [], [], [], [plain, typeset]));
}

afterEach(() => vi.unstubAllGlobals());

describe("site default theme fonts (#471)", () => {
  it("keeps the admin's heading font when the pack carries none", () => {
    const { result } = setup({ font: "inter", headingFont: "jetbrains" });
    act(() => result.current.applyDefaultTheme("Plain"));
    expect(result.current.settings.theme.font).toBe("inter");
    expect(result.current.settings.theme.headingFont).toBe("jetbrains");
  });

  it("takes the pack's fonts when it carries them", () => {
    const { result } = setup({ font: "inter", headingFont: "jetbrains" });
    act(() => result.current.applyDefaultTheme("Typeset"));
    expect(result.current.settings.theme.font).toBe("lora");
    expect(result.current.settings.theme.headingFont).toBe("poppins");
  });

  // #823: a look at a theme with fonts, and back, left the site in them.
  it("gives the site its own fonts back after a theme that brought some", () => {
    const { result } = setup({ preset: "Plain", font: "inter", headingFont: "jetbrains" });
    const fonts = () => [result.current.settings.theme.font, result.current.settings.theme.headingFont];
    act(() => result.current.applyDefaultTheme("Typeset"));
    act(() => result.current.applyDefaultTheme("Typeset"));
    expect(fonts()).toEqual(["lora", "poppins"]);
    act(() => result.current.applyDefaultTheme("Plain"));
    expect(fonts()).toEqual(["inter", "jetbrains"]);
    // One changed while that theme was on is the site's own.
    act(() => result.current.applyDefaultTheme("Typeset"));
    act(() => result.current.updateTheme({ font: "rubik" }));
    act(() => result.current.applyDefaultTheme("Plain"));
    expect(fonts()).toEqual(["rubik", "jetbrains"]);
  });

  it("clears light mode's font when a new dark default is applied", () => {
    const { result } = setup({ fontLight: "nunito" });
    act(() => result.current.applyDefaultTheme("Plain"));
    expect(result.current.settings.theme.fontLight).toBeUndefined();
  });

  it("clears light mode's font when light goes back to following dark", () => {
    const { result } = setup({ preset: "Plain" });
    act(() => result.current.applyLightDefault("Typeset"));
    expect(result.current.settings.theme.fontLight).toBe("lora");
    act(() => result.current.applyLightDefault(""));
    expect(result.current.settings.theme.fontLight).toBeUndefined();
    expect(result.current.settings.theme.headingFontLight).toBeUndefined();
  });
});

// #1265: a site theme has light mode's fonts now, and #824 its type settings
// per mode. As the site's default it brings both; what it leaves out stays
// the site's own, as its fonts do.
describe("site default theme: light fonts and type settings (#1265, #824)", () => {
  const twoFaced: ThemePack = {
    ...THEME_PACKS[0],
    name: "Two-faced",
    font: "lora",
    fontLight: "inter",
    headingFont: "poppins",
    headingFontLight: "oswald",
    typography: { textSize: "large", numberFont: "jetbrains" },
    typographyLight: { headingCase: "smallcaps" },
  };
  const setup2 = (theme: Partial<Settings["theme"]> = {}) => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    const base = settingsSchema.parse({});
    const darkOnly: ThemePack = { ...plain, name: "Dark only", typography: { textSize: "large" } };
    return renderHook(() => useSettingsDraft({ ...base, theme: { ...base.theme, ...theme } }, [], [], [], [plain, typeset, twoFaced, darkOnly]));
  };

  it("takes the theme's light fonts and its type settings for each mode", () => {
    const { result } = setup2({ fontLight: "nunito", typography: { headingWeight: "bold" } });
    act(() => result.current.applyDefaultTheme("Two-faced"));
    expect(result.current.settings.theme).toMatchObject({
      font: "lora",
      fontLight: "inter",
      headingFont: "poppins",
      headingFontLight: "oswald",
      typography: { textSize: "large", numberFont: "jetbrains" },
      typographyLight: { headingCase: "smallcaps" },
    });
  });

  it("keeps the site's type settings under a theme without any, and gives them back after one that brought some", () => {
    const { result } = setup2({ preset: "Plain", typography: { headingWeight: "bold" } });
    act(() => result.current.applyDefaultTheme("Typeset"));
    expect(result.current.settings.theme.typography).toEqual({ headingWeight: "bold" });
    act(() => result.current.applyDefaultTheme("Two-faced"));
    expect(result.current.settings.theme.typography).toEqual({ textSize: "large", numberFont: "jetbrains" });
    act(() => result.current.applyDefaultTheme("Plain"));
    expect(result.current.settings.theme.typography).toEqual({ headingWeight: "bold" });
    // Light mode's went with the theme that had them.
    expect(result.current.settings.theme.typographyLight).toBeUndefined();
    expect(result.current.settings.theme.fontLight).toBeUndefined();
  });

  it("gives a separate light theme its light look's fonts and type, and the dark theme's own back after", () => {
    const { result } = setup2();
    act(() => result.current.applyDefaultTheme("Two-faced"));
    act(() => result.current.applyLightDefault("Typeset"));
    expect(result.current.settings.theme).toMatchObject({ fontLight: "lora", headingFontLight: "poppins" });
    expect(result.current.settings.theme.typographyLight).toBeUndefined();
    act(() => result.current.applyLightDefault(""));
    expect(result.current.settings.theme).toMatchObject({ fontLight: "inter", headingFontLight: "oswald", typographyLight: { headingCase: "smallcaps" } });
    // As a light theme, it's its light look that's worn.
    act(() => result.current.applyDefaultTheme("Plain"));
    act(() => result.current.applyLightDefault("Two-faced"));
    expect(result.current.settings.theme).toMatchObject({ fontLight: "inter", headingFontLight: "oswald", typographyLight: { headingCase: "smallcaps" } });
  });

  it("has the site's default follow an edit to its theme's light fonts and type settings", () => {
    const { result } = setup2();
    act(() => result.current.applyDefaultTheme("Two-faced"));
    act(() =>
      result.current.followDefaultTheme(twoFaced, { ...twoFaced, fontLight: "rubik", typography: { textSize: "small" }, typographyLight: undefined })
    );
    expect(result.current.settings.theme).toMatchObject({ fontLight: "rubik", typography: { textSize: "small" } });
    expect(result.current.settings.theme.typographyLight).toBeUndefined();
  });

  // The review of #824: Standard in the theme editor, or Reset to original,
  // cleared the theme and left the site in its old type settings.
  it("puts the site back to standard when its default theme's type settings are set standard", () => {
    const { result } = setup2({ preset: "Plain" });
    const large = { ...plain, typography: { textSize: "large" as const, headingWeight: "bold" as const } };
    act(() => result.current.followDefaultTheme(plain, large));
    expect(result.current.settings.theme.typography).toEqual({ textSize: "large", headingWeight: "bold" });
    // One setting back to standard, then all of them.
    act(() => result.current.followDefaultTheme(large, { ...plain, typography: { headingWeight: "bold" } }));
    expect(result.current.settings.theme.typography).toEqual({ headingWeight: "bold" });
    act(() => result.current.followDefaultTheme({ ...plain, typography: { headingWeight: "bold" } }, plain));
    expect(result.current.settings.theme.typography).toBeUndefined();
    // Light mode's too.
    act(() => result.current.followDefaultTheme(plain, { ...plain, typographyLight: { headingCase: "normal" } }));
    expect(result.current.settings.theme.typographyLight).toEqual({ headingCase: "normal" });
    act(() => result.current.followDefaultTheme({ ...plain, typographyLight: { headingCase: "normal" } }, plain));
    expect(result.current.settings.theme.typographyLight).toBeUndefined();
  });

  it("gives the site its own type settings back when the theme that brought some drops them, and leaves ones set since", () => {
    const { result } = setup2({ preset: "Plain", typography: { headingWeight: "bold" } });
    act(() => result.current.applyDefaultTheme("Two-faced"));
    expect(result.current.settings.theme.typography).toEqual({ textSize: "large", numberFont: "jetbrains" });
    act(() => result.current.followDefaultTheme(twoFaced, { ...twoFaced, typography: undefined }));
    expect(result.current.settings.theme.typography).toEqual({ headingWeight: "bold" });
    // Set on Site look since: the site's own, whatever the theme does.
    act(() => result.current.applyDefaultTheme("Two-faced"));
    act(() => result.current.updateTheme({ typography: { textSize: "small" } }));
    act(() => result.current.followDefaultTheme(twoFaced, { ...twoFaced, typography: undefined }));
    expect(result.current.settings.theme.typography).toEqual({ textSize: "small" });
  });

  // The review of #824: with light mode another theme's, an edit to the
  // default theme's light look wrote over it wherever neither theme had
  // anything (undefined equals undefined).
  it("leaves light mode alone when it's another theme's and the default theme's light look is edited", () => {
    const { result } = setup2();
    act(() => result.current.applyDefaultTheme("Typeset"));
    act(() => result.current.applyLightDefault("Plain"));
    const light = () => {
      const t = result.current.settings.theme;
      return {
        designLight: t.designLight,
        sceneLight: t.sceneLight,
        backgroundLight: t.backgroundLight,
        foregroundLight: t.foregroundLight,
        fontLight: t.fontLight,
        headingFontLight: t.headingFontLight,
        typographyLight: t.typographyLight,
        statusLight: t.statusLight,
        wallpaperLight: t.wallpaperLight,
      };
    };
    const before = light();
    expect(result.current.settings.theme.presetLight).toBe("Plain");
    expect(before).toMatchObject({ typographyLight: undefined, statusLight: undefined, wallpaperLight: undefined });
    act(() =>
      result.current.followDefaultTheme(typeset, {
        ...typeset,
        typography: { textSize: "large" },
        typographyLight: { textSize: "small" },
        fontLight: "rubik",
        headingFontLight: "oswald",
        statusLight: { up: "#11aa77", down: "#cc3344", warning: "#ddaa00", info: "#2299dd" },
        wallpaperLight: { src: "/backgrounds/linen.svg", blur: 0, dim: 0, fit: "tile" },
      })
    );
    expect(light()).toEqual(before);
    // Dark mode's still follow.
    expect(result.current.settings.theme.typography).toEqual({ textSize: "large" });
    // Light following dark again, the theme's light look is followed.
    act(() => result.current.applyLightDefault(""));
    act(() => result.current.followDefaultTheme(typeset, { ...typeset, typographyLight: { textSize: "small" } }));
    expect(result.current.settings.theme.typographyLight).toEqual({ textSize: "small" });
  });

  // The review of #824: a default theme with no type settings dropped the
  // site's own for light mode, which the theme schedule keeps.
  it("keeps the site's own light type settings under a theme without any, and gives them back after one that brought some", () => {
    const { result } = setup2({ preset: "Plain", typography: { headingWeight: "bold" }, typographyLight: { textSize: "small" } });
    const type = () => [result.current.settings.theme.typography, result.current.settings.theme.typographyLight];
    act(() => result.current.applyDefaultTheme("Typeset"));
    expect(type()).toEqual([{ headingWeight: "bold" }, { textSize: "small" }]);
    act(() => result.current.applyDefaultTheme("Two-faced"));
    expect(type()).toEqual([{ textSize: "large", numberFont: "jetbrains" }, { headingCase: "smallcaps" }]);
    act(() => result.current.applyDefaultTheme("Plain"));
    expect(type()).toEqual([{ headingWeight: "bold" }, { textSize: "small" }]);
    // A theme with dark's alone: light follows them, and the site's own come back after.
    act(() => result.current.applyDefaultTheme("Dark only"));
    expect(type()).toEqual([{ textSize: "large" }, undefined]);
    act(() => result.current.applyDefaultTheme("Plain"));
    expect(type()).toEqual([{ headingWeight: "bold" }, { textSize: "small" }]);
    // A separate light theme's are its own, not the site's: they go with it.
    act(() => result.current.applyLightDefault("Two-faced"));
    expect(type()).toEqual([{ headingWeight: "bold" }, { headingCase: "smallcaps" }]);
    act(() => result.current.applyDefaultTheme("Typeset"));
    expect(type()).toEqual([{ headingWeight: "bold" }, { textSize: "small" }]);
  });
});

// The Fonts card on Site look (#824): how the type is set sits with the
// fonts it's set in, and the sample shows it.
describe("Site look's Fonts card (#824)", () => {
  function Look({ theme }: { theme: Partial<Settings["theme"]> }) {
    const base = settingsSchema.parse({});
    const d = useSettingsDraft({ ...base, theme: { ...base.theme, ...theme } }, [], [], [], [plain]);
    return (
      <>
        <GeneralSection d={d} themePacks={[plain]} only="look" />
        <output data-testid="theme">{JSON.stringify({ typography: d.settings.theme.typography, typographyLight: d.settings.theme.typographyLight })}</output>
      </>
    );
  }
  const theme = () => JSON.parse(screen.getByTestId("theme").textContent!);
  const press = (group: string, name: string) => act(() => within(screen.getByRole("group", { name: group })).getByRole("button", { name }).click());
  const sample = () => [...document.querySelectorAll<HTMLElement>("[data-font-sample] > div")];

  it("sets the text size and the headings, the sample set the same way", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    render(<Look theme={{}} />);
    expect(theme()).toEqual({});
    expect(sample()).toHaveLength(1);
    expect(sample()[0].style.getPropertyValue("--text-size")).toBe("1");
    press("Text size", "Large");
    press("Heading weight", "Bold");
    press("Case of section labels", "Small caps");
    expect(theme()).toEqual({ typography: { textSize: "large", headingWeight: "bold", headingCase: "smallcaps" } });
    const one = sample()[0];
    expect(one.className).toContain("type-scope");
    expect(one.style.getPropertyValue("--text-size")).toBe("1.15");
    expect(one.style.getPropertyValue("--heading-weight")).toBe("700");
    expect(one.style.getPropertyValue("--label-caps")).toBe("small-caps");
    // Standard again leaves nothing stored.
    press("Text size", "Standard");
    press("Heading weight", "Standard");
    press("Case of section labels", "Capitals");
    expect(theme()).toEqual({});
  });

  it("gives light mode its own only when asked, starting from the default's", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    render(<Look theme={{ typography: { textSize: "large", numberFont: "jetbrains" } }} />);
    expect(screen.queryByRole("group", { name: "Light mode text size" })).toBeNull();
    press("Light mode's number font, text size and headings", "Its own");
    expect(theme().typographyLight).toEqual({ textSize: "large", numberFont: "jetbrains" });
    press("Light mode text size", "Standard");
    expect(theme()).toEqual({ typography: { textSize: "large", numberFont: "jetbrains" }, typographyLight: { numberFont: "jetbrains" } });
    // Two samples now, each mode's own.
    expect(sample().map((el) => [el.style.getPropertyValue("--text-size"), el.getAttribute("data-numbers")])).toEqual([
      ["1.15", "jetbrains"],
      ["1", "jetbrains"],
    ]);
    press("Light mode's number font, text size and headings", "Same as default");
    expect(theme()).toEqual({ typography: { textSize: "large", numberFont: "jetbrains" } });
    expect(sample()).toHaveLength(1);
  });
});

// #446: the default theme and the light mode look were recorded and matched
// by the pack's name, so renaming a saved pack left both pickers on nothing.
describe("site default theme by pack key (#446)", () => {
  const mine: ThemePack = { ...THEME_PACKS[0], key: "custom-ab12cd34", name: "Mine" };
  const night: ThemePack = { ...THEME_PACKS[1], key: "custom-cd56ef78", name: "Night" };
  const draft = (theme: Partial<Settings["theme"]>, packs: ThemePack[]) => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    const base = settingsSchema.parse({});
    const settings = { ...base, theme: { ...base.theme, ...theme } };
    return renderHook(() => useSettingsDraft(settings, [], [], [], packs));
  };

  it("records the packs by key", () => {
    const { result } = draft({}, [mine, night]);
    act(() => result.current.applyDefaultTheme("custom-ab12cd34"));
    act(() => result.current.applyLightDefault("custom-cd56ef78"));
    expect(result.current.settings.theme.preset).toBe("custom-ab12cd34");
    expect(result.current.settings.theme.presetLight).toBe("custom-cd56ef78");
  });

  function Picker({ theme, packs }: { theme: Partial<Settings["theme"]>; packs: ThemePack[] }) {
    const base = settingsSchema.parse({});
    const d = useSettingsDraft({ ...base, theme: { ...base.theme, ...theme } }, [], [], [], packs);
    return <GeneralSection d={d} themePacks={packs} only="look" />;
  }
  const selected = (label: string) =>
    (screen.getByRole("combobox", { name: new RegExp(`^${label}`) }) as HTMLSelectElement).selectedOptions[0]
      ?.textContent;

  it("keeps the pickers on a pack after it's renamed", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    const renamed = [{ ...mine, name: "Mine, renamed" }, { ...night, name: "Night, renamed" }];
    render(<Picker theme={{ preset: "custom-ab12cd34", presetLight: "custom-cd56ef78" }} packs={renamed} />);
    expect(selected("Default theme")).toBe("Mine, renamed");
    expect(selected("Light mode look")).toBe("Night, renamed");
  });

  it("still selects a pack a config from before keys names", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    render(<Picker theme={{ preset: "Mine", presetLight: "Night" }} packs={[mine, night]} />);
    expect(selected("Default theme")).toBe("Mine");
    expect(selected("Light mode look")).toBe("Night");
  });
});

// #725: picking a theme for the site kept only its dark accent, so light
// mode wore it, unlike the same theme put on by the schedule.
describe("a site theme's light accent (#725)", () => {
  const observatory = THEME_PACKS.find((p) => p.name === "Observatory")!;
  const tide = THEME_PACKS.find((p) => p.name === "Tide")!;
  const draft = (theme: Partial<Settings["theme"]> = {}) => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    const base = settingsSchema.parse({});
    return renderHook(() => useSettingsDraft({ ...base, theme: { ...base.theme, ...theme } }, [], [], [], THEME_PACKS));
  };

  it("keeps the theme's own light accent", () => {
    const { result } = draft();
    act(() => result.current.applyDefaultTheme(observatory.name));
    const t = result.current.settings.theme;
    expect([t.accentFrom, t.accentTo]).toEqual([observatory.dark.accentFrom, observatory.dark.accentTo]);
    expect([t.accentFromLight, t.accentToLight]).toEqual([observatory.light.accentFrom, observatory.light.accentTo]);
  });

  it("gives a separate light theme its own accent, and the dark theme's back when light follows dark again", () => {
    const { result } = draft({ preset: observatory.name });
    act(() => result.current.applyLightDefault(tide.name));
    expect(result.current.settings.theme.accentFromLight).toBe(tide.light.accentFrom);
    act(() => result.current.applyLightDefault(""));
    expect(result.current.settings.theme.accentFromLight).toBe(observatory.light.accentFrom);
  });
});
