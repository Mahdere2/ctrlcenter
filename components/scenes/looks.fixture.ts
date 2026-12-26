import type { Mode } from "../prefs/themeApply";
import type { SceneLook, SceneProps } from "./index";

// The stock look's two pages, for a scene's tests; `over` changes both.
const STOCK: Record<Mode, SceneLook> = {
  dark: {
    mode: "dark",
    light: false,
    pageColor: "#06070d",
    inkColor: "#f4f4f6",
    accentFrom: "#a78bfa",
    accentTo: "#22d3ee",
    wallpaper: false,
  },
  light: {
    mode: "light",
    light: true,
    pageColor: "#eceef3",
    inkColor: "#181b24",
    accentFrom: "#a78bfa",
    accentTo: "#22d3ee",
    wallpaper: false,
  },
};

export const looksFor = (over: Partial<SceneLook> = {}): SceneProps["looks"] => ({
  dark: { ...STOCK.dark, ...over },
  light: { ...STOCK.light, ...over },
});
