import { describe, it, expect, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { PrefsProvider, useLookPrefs, type DefaultTheme } from "@/components/PrefsProvider";
import { themePaint, type PaintDefaults, type PaintIds } from "@/lib/theme-paint";
import { DENSITY_IDS, DESIGN_IDS, SCENE_IDS, type ThemePack } from "@/lib/theme";
import { FONT_IDS } from "@/lib/fonts";
import { sanitizeTypography, type Typography } from "@/lib/typography";

// The type settings a browser has stored are read twice: by the no-flash
// script before the page draws (themePaint.readStored), and by the look's
// state once it has (loadTypography, then useLook). Where the two read a
// stored value differently, the page draws one way and changes to the
// other: a light look set standard (`{}`) was drawn standard, then became
// the site's Large (the review of #824). So both are run here on the same
// stored values, over the same site defaults, and compared.

const IDS: PaintIds = { design: DESIGN_IDS, scene: SCENE_IDS, font: FONT_IDS, density: DENSITY_IDS };
const BASE: DefaultTheme = { mode: "dark", design: "glass", scene: "aurora", font: "jakarta", accentFrom: "#a5f3fc", accentTo: "#4ade80" };

const SITES: [string, Partial<DefaultTheme>][] = [
  ["a site with standard type", {}],
  ["a site set to Large", { typography: { textSize: "large" } }],
  ["a site set to Large, its light mode standard", { typography: { textSize: "large" }, typographyLight: {} }],
  ["a site whose light mode alone is set", { typographyLight: { headingCase: "normal", numberFont: "jetbrains" } }],
];

// One mode's stored value: a choice, none, and everything a hand, an older
// copy or a newer one could have left there.
const STORED: unknown[] = [
  null,
  "none",
  {},
  { textSize: "large" },
  { textSize: "small", headingWeight: "bold", headingSpacing: "wide", headingCase: "smallcaps", numberFont: "jetbrains" },
  { textSize: "standard", headingCase: "uppercase" },
  { textSize: "huge" },
  { numberFont: "comic" },
  { textSize: "huge", headingWeight: "bold" },
  [],
  "large",
  5,
  true,
];

function Probe() {
  const { typographyFor } = useLookPrefs();
  return <output data-testid="type">{JSON.stringify({ dark: typographyFor("dark"), light: typographyFor("light") })}</output>;
}

function state(site: DefaultTheme) {
  const { unmount } = render(
    <PrefsProvider defaults={{ timezone: "UTC", latitude: 0, longitude: 0, units: "metric" }} weatherEnabled={false} defaultTheme={site}>
      <Probe />
    </PrefsProvider>
  );
  const out = JSON.parse(screen.getByTestId("type").textContent!) as Record<"dark" | "light", Typography | null>;
  unmount();
  return out;
}

// What the script would paint: the parts that aren't standard, as the
// state has them, null when there's none.
const script = (site: DefaultTheme, mode: "dark" | "light") =>
  sanitizeTypography(themePaint.readStored(window.localStorage, { ...site, mode } as PaintDefaults, IDS, true).typography);

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;
});

describe("stored type settings, read by the no-flash script and by the look's state (#824)", () => {
  for (const [name, patch] of SITES) {
    const site = { ...BASE, ...patch };
    it(`are read alike on ${name}`, () => {
      for (const dark of STORED) {
        for (const light of [dark, null, {}]) {
          window.localStorage.setItem("ctrlcenter:typography", JSON.stringify({ dark, light }));
          const got = state(site);
          const where = `stored ${JSON.stringify({ dark, light })}`;
          expect({ where, dark: got.dark, light: got.light }).toEqual({ where, dark: script(site, "dark"), light: script(site, "light") });
        }
      }
    });
  }

  it("are read alike whatever the key holds", () => {
    const site = { ...BASE, typography: { textSize: "large" as const } };
    for (const raw of ["{not json", '"large"', "null", "[]", "{}", '{"dark":{}}', '{"light":{"textSize":"small"}}']) {
      window.localStorage.setItem("ctrlcenter:typography", raw);
      const got = state(site);
      expect({ raw, ...got }).toEqual({ raw, dark: script(site, "dark"), light: script(site, "light") });
    }
  });

  // The case the review found: a look whose light mode is standard, on a
  // site set to Large, came back Large after a reload.
  it("keeps a light look set standard over a site set to Large", () => {
    const site = { ...BASE, typography: { textSize: "large" as const } };
    window.localStorage.setItem("ctrlcenter:typography", JSON.stringify({ dark: { headingWeight: "bold" }, light: {} }));
    expect(state(site)).toEqual({ dark: { headingWeight: "bold" }, light: null });
    expect(script(site, "light")).toBeNull();
  });
});

// A site theme with a mode set standard (`{}`), applied by a visitor: what
// it stores must be read back as chosen.
describe("a site theme whose light look is standard", () => {
  it("is still standard after a reload, on a site set to Large", () => {
    const colors = {
      dark: { background: "#171512", foreground: "#ebe5d8", accentFrom: "#e8b04b", accentTo: "#d9674f" },
      light: { background: "#f4efe4", foreground: "#2a2521", accentFrom: "#b7791f", accentTo: "#b4473a" },
    };
    const pack: ThemePack = { name: "Ledger", design: "paper", scene: "none", typography: { textSize: "small" }, typographyLight: {}, ...colors };
    const site = { ...BASE, typography: { textSize: "large" as const } };
    function Apply() {
      const { applyPack } = useLookPrefs();
      return (
        <>
          <button onClick={() => applyPack(pack, "dark")}>dark</button>
          <button onClick={() => applyPack(pack, "light")}>light</button>
        </>
      );
    }
    const { unmount } = render(
      <PrefsProvider defaults={{ timezone: "UTC", latitude: 0, longitude: 0, units: "metric" }} weatherEnabled={false} defaultTheme={site}>
        <Apply />
      </PrefsProvider>
    );
    act(() => screen.getByText("dark").click());
    act(() => screen.getByText("light").click());
    unmount();
    expect(state(site)).toEqual({ dark: { textSize: "small" }, light: null });
    expect(script(site, "light")).toBeNull();
    expect(script(site, "dark")).toEqual({ textSize: "small" });
  });
});
