import { beforeEach, describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { PrefsProvider } from "@/components/PrefsProvider";
import { SAFE_SEMANTIC } from "@/lib/theme";
import ColorsTab from "./ColorsTab";
import { useThemeDraft } from "./useThemeDraft";

// The Colors tab's color-blind safe set (#833): both modes at once, and the
// standard colors back with a second press.
const OWN = { up: "#004400", down: "#770000", warning: "#663300", info: "#003366" };

function Colors() {
  const d = useThemeDraft();
  return (
    <>
      <ColorsTab d={d} />
      <button onClick={() => d.setStatusColors(OWN, "light")}>pick my own</button>
      <p data-testid="light">{JSON.stringify(d.statusFor("light"))}</p>
    </>
  );
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("style");
  document.documentElement.className = "";
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;
});

const show = () =>
  render(
    <PrefsProvider
      defaults={{ timezone: "UTC", latitude: 0, longitude: 0, units: "metric" }}
      weatherEnabled={false}
      defaultTheme={{ mode: "dark", design: "glass", scene: "aurora", font: "jakarta", accentFrom: "#a5f3fc", accentTo: "#4ade80" }}
    >
      <Colors />
    </PrefsProvider>
  );

describe("the color-blind safe status colors", () => {
  it("bring back what was picked before them when they're pressed off", () => {
    show();
    act(() => screen.getByText("pick my own").click());
    const button = screen.getByRole("button", { name: "Color-blind safe" });
    act(() => button.click());
    expect(JSON.parse(screen.getByTestId("light").textContent!)).toEqual(SAFE_SEMANTIC.light);
    act(() => button.click());
    expect(JSON.parse(screen.getByTestId("light").textContent!)).toEqual(OWN);
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("go on in dark and light with a press, and off with another", () => {
    show();
    const button = screen.getByRole("button", { name: "Color-blind safe" });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    act(() => button.click());
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(document.documentElement.style.getPropertyValue("--status-up")).toBe(SAFE_SEMANTIC.dark.up);
    expect(JSON.parse(screen.getByTestId("light").textContent!)).toEqual(SAFE_SEMANTIC.light);
    act(() => button.click());
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(document.documentElement.style.getPropertyValue("--status-up")).toBe("");
  });
});
