import { describe, it, expect, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { PrefsProvider, useLookPrefs, type DefaultTheme } from "@/components/PrefsProvider";
import { themePaint, type PaintDefaults, type PaintIds } from "@/lib/theme-paint";
import { DENSITY_IDS, DESIGN_IDS, SCENE_IDS, packKey, type ThemePack } from "@/lib/theme";
import { FONT_IDS } from "@/lib/fonts";
import { sanitizeIcons, type IconStyle } from "@/lib/icon-style";
import { worn } from "@/components/theme-builder/wornTheme";

// How icons are drawn (#832), as the page's state has it and as the no-flash
// script paints it before that: over the same stored values, the two must
// come to the same, or the page draws one way and changes to the other.

const IDS: PaintIds = { design: DESIGN_IDS, scene: SCENE_IDS, font: FONT_IDS, density: DENSITY_IDS };
const colors = {
  dark: { background: "#171512", foreground: "#ebe5d8", accentFrom: "#e8b04b", accentTo: "#d9674f" },
  light: { background: "#f4efe4", foreground: "#2a2521", accentFrom: "#b7791f", accentTo: "#b4473a" },
};
const PLAIN: ThemePack = { name: "Plain", design: "flat", scene: "none", ...colors };
const MONO: ThemePack = { name: "Mono", design: "flat", scene: "none", icons: { color: "mono", shape: "circle" }, ...colors };
const STOCK: ThemePack = { name: "Stock icons", design: "flat", scene: "none", icons: {}, ...colors };
const PACKS = [PLAIN, MONO, STOCK];
const BASE: DefaultTheme = { mode: "dark", design: "glass", scene: "aurora", font: "jakarta", accentFrom: "#a5f3fc", accentTo: "#4ade80" };

function Probe() {
  const look = useLookPrefs();
  return (
    <>
      {PACKS.map((p) => (
        <button key={p.name} onClick={() => look.applyPack(p, "dark")}>
          {p.name}
        </button>
      ))}
      <button onClick={() => look.applyPack(MONO, "light")}>Mono light</button>
      <button onClick={() => look.applyPack(PLAIN, "light")}>Plain light</button>
      <button onClick={() => look.setIconPart({ size: "large" }, "dark")}>large</button>
      <button onClick={() => look.setIconPart({ size: "large" }, "light")}>large, from light</button>
      <button onClick={() => look.setIconPart({ color: "original", shape: undefined, size: "standard" }, "dark")}>as drawn</button>
      <button onClick={() => look.saveNamedTheme("Kept")}>save</button>
      <button onClick={() => look.applyNamedTheme(look.customThemes[0].id)}>wear saved</button>
      <button onClick={() => look.resetTheme()}>reset</button>
      <output data-testid="icons">{JSON.stringify({ dark: look.iconsFor("dark"), light: look.iconsFor("light") })}</output>
      <output data-testid="active">{worn(look, PACKS, "dark")?.pack?.name}</output>
      <output data-testid="active light">{worn(look, PACKS, "light")?.pack?.name}</output>
      <output data-testid="saved">{JSON.stringify(look.customThemes.map(({ icons, iconsLight }) => ({ icons, iconsLight })))}</output>
    </>
  );
}
const show = (site: DefaultTheme, policy: "all" | "packs" = "all") =>
  render(
    <PrefsProvider defaults={{ timezone: "UTC", latitude: 0, longitude: 0, units: "metric" }} weatherEnabled={false} defaultTheme={site} visitorTheming={policy} packs={PACKS}>
      <Probe />
    </PrefsProvider>
  );
const icons = () => JSON.parse(screen.getByTestId("icons").textContent!) as Record<"dark" | "light", IconStyle | null>;
const stored = () => JSON.parse(window.localStorage.getItem("ctrlcenter:icons") ?? "null");
const click = (name: string) => act(() => screen.getByText(name).click());
const script = (site: DefaultTheme, mode: "dark" | "light", policy = "all") =>
  sanitizeIcons(
    themePaint.readStored(window.localStorage, { ...site, mode, policy, packs: PACKS.map((p) => ({ ...p, key: packKey(p) })) } as PaintDefaults, IDS, true).icons
  );

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("style");
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;
});

describe("stored icon styles, read by the no-flash script and by the look's state (#832)", () => {
  const STORED: unknown[] = [null, "none", {}, { color: "mono" }, { color: "accent", shape: "squircle", size: "small" }, { color: "original" }, { shape: "star" }, { shape: "star", size: "large" }, [], "mono", 5];
  for (const [name, patch] of [
    ["a site with icons as the app draws them", {}],
    ["a site whose icons are mono", { icons: { color: "mono" as const } }],
  ] as [string, Partial<DefaultTheme>][]) {
    const site = { ...BASE, ...patch };
    it(`are read alike on ${name}`, () => {
      const pairs = STORED.flatMap((dark) => [dark, null, "none"].map((light) => JSON.stringify({ dark, light })));
      for (const raw of [...pairs, "{not json", '"mono"', "null", "[]", '{"light":{"size":"large"}}']) {
        window.localStorage.setItem("ctrlcenter:icons", raw);
        const { unmount } = show(site);
        expect({ raw, ...icons() }).toEqual({ raw, dark: script(site, "dark"), light: script(site, "light") });
        unmount();
      }
    });
  }
});

describe("the icons of a look (#832)", () => {
  it("come with a theme that has some, and go with it", () => {
    show(BASE);
    click("Mono");
    expect(icons()).toEqual({ dark: { color: "mono", shape: "circle" }, light: null });
    expect(document.documentElement.dataset.iconColor).toBe("mono");
    expect(document.documentElement.style.getPropertyValue("--icon-radius")).toBe("50%");
    expect(script(BASE, "dark")).toEqual({ color: "mono", shape: "circle" });
    expect(screen.getByTestId("active").textContent).toBe("Mono");
    click("Plain");
    expect(icons().dark).toBeNull();
    expect(stored()).toBeNull();
    expect(document.documentElement.dataset.iconColor).toBeUndefined();
    expect(document.documentElement.style.getPropertyValue("--icon-radius")).toBe("");
    // The one that's on, not its twin with other icons, nor Stock icons,
    // which has the same here: a site whose own are as the app draws them.
    expect(screen.getByTestId("active").textContent).toBe("Plain");
  });

  // A theme and a copy of it given icons: each is only itself, in both modes.
  it("tell a theme from its copy with other icons", () => {
    // Put on, then set back to how the app draws them: Mono no longer, but
    // changed from it (#1353), though it's just like Plain.
    show(BASE);
    for (const mode of ["", " light"]) {
      click(`Mono${mode}`);
      expect(screen.getByTestId(`active${mode}`).textContent).toBe("Mono");
      click("as drawn");
      expect(screen.getByTestId(`active${mode}`).textContent).toBe("");
      click(`Plain${mode}`);
      expect(screen.getByTestId(`active${mode}`).textContent).toBe("Plain");
    }
  });

  it("name the site's default theme, and the light one it has beside it, whose icons it doesn't take", () => {
    const mono: DefaultTheme = { ...BASE, design: "flat", scene: "none", ...colors.dark, backgroundLight: colors.light.background, foregroundLight: colors.light.foreground, accentFromLight: colors.light.accentFrom, accentToLight: colors.light.accentTo, icons: MONO.icons, own: { font: "jakarta" } };
    const { unmount } = show(mono);
    expect([screen.getByTestId("active").textContent, screen.getByTestId("active light").textContent]).toEqual(["Mono", "Mono"]);
    unmount();
    // Light in a theme with none of these icons, which are the default's.
    show({ ...mono, icons: { size: "small" } });
    expect(screen.getByTestId("active").textContent).toBe("");
    expect(screen.getByTestId("active light").textContent).toContain("Plain");
  });

  it("are the site's own under a theme that has none, not the ones its default theme brought", () => {
    const site: DefaultTheme = { ...BASE, icons: { color: "accent" }, own: { font: "jakarta", icons: { size: "small" } } };
    show(site);
    expect(icons().dark).toEqual({ color: "accent" });
    click("Plain");
    expect(icons().dark).toEqual({ size: "small" });
    expect(script(site, "dark")).toEqual({ size: "small" });
    // A theme can say they're as the app draws them, which isn't having none.
    click("Stock icons");
    expect(icons().dark).toBeNull();
    expect(stored()?.dark).toBe("none");
    expect(script(site, "dark")).toBeNull();
  });

  it("are one set once changed, the mode's being edited, where two themes had made them differ", () => {
    show({ ...BASE, icons: { color: "accent" } });
    click("Mono");
    // Two themes' looks, saved as they are.
    click("save");
    expect(JSON.parse(screen.getByTestId("saved").textContent!)).toEqual([{ icons: { color: "mono", shape: "circle" }, iconsLight: { color: "accent" } }]);
    click("large");
    const large = { color: "mono", shape: "circle", size: "large" };
    expect(icons()).toEqual({ dark: large, light: large });
    // The theme isn't what's worn any more.
    expect(screen.getByTestId("active").textContent).toBe("");
    click("as drawn");
    expect(icons()).toEqual({ dark: null, light: null });
    // As the app draws them, over a site's that aren't.
    expect(stored()).toEqual({ dark: "none", light: "none" });
    click("wear saved");
    expect(icons()).toEqual({ dark: { color: "mono", shape: "circle" }, light: { color: "accent" } });
    click("large, from light");
    expect(icons()).toEqual({ dark: { color: "accent", size: "large" }, light: { color: "accent", size: "large" } });
    click("reset");
    expect(icons()).toEqual({ dark: { color: "accent" }, light: { color: "accent" } });
  });

  it("are no choice at all once they're as the app draws them on a site that has them so", () => {
    show(BASE);
    click("large");
    expect(stored()).toEqual({ dark: { size: "large" }, light: { size: "large" } });
    click("as drawn");
    expect(stored()).toBeNull();
  });

  it("follow the chosen theme under \"Themes only\", by the page and the script alike", () => {
    window.localStorage.setItem("ctrlcenter:pack", JSON.stringify({ dark: packKey(MONO), light: packKey(PLAIN) }));
    window.localStorage.setItem("ctrlcenter:icons", JSON.stringify({ dark: { size: "small" }, light: { size: "small" } }));
    const site: DefaultTheme = { ...BASE, icons: { color: "accent" }, own: { font: "jakarta" } };
    show(site, "packs");
    expect(icons()).toEqual({ dark: { color: "mono", shape: "circle" }, light: null });
    expect(script(site, "dark", "packs")).toEqual({ color: "mono", shape: "circle" });
    expect(script(site, "light", "packs")).toBeNull();
  });
});
