import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PrefsProvider, useLookPrefs, useShowSiteLook } from "@/components/PrefsProvider";
import { configSchema, type Settings, type ThemeEntryConfig } from "@/lib/schema";
import { THEME_PACKS, packKey } from "@/lib/theme";
import { withDefaultTheme } from "@/lib/site-theme";
import { siteLookOf } from "./siteLook";

// #937: the layout that draws the site's look isn't drawn again on a move
// between pages, so a look stored in Admin is handed to the open page.
const settings = configSchema.parse({}).settings;
const pack = (name: string) => THEME_PACKS.find((p) => p.name === name)!;
const wearing = (name: string, more: Partial<Settings> = {}): Settings => ({ ...settings, ...more, theme: { ...withDefaultTheme(settings.theme, pack(name), THEME_PACKS), mode: "dark" } });
const den: ThemeEntryConfig = { ...pack("Bloom"), builtin: undefined, key: "t-den", name: "Den" };

function Probe({ next }: { next: ReturnType<typeof siteLookOf> }) {
  const show = useShowSiteLook();
  const look = useLookPrefs();
  return (
    <button onClick={() => show(next)}>
      {look.design} {look.scene}
    </button>
  );
}

describe("a site look that was just stored", () => {
  beforeEach(() => localStorage.clear());

  const tree = (served: ReturnType<typeof siteLookOf>, next: ReturnType<typeof siteLookOf>) => (
    <PrefsProvider defaults={{ timezone: "UTC", latitude: 0, longitude: 0, units: "metric" }} weatherEnabled={false} {...served}>
      <Probe next={next} />
    </PrefsProvider>
  );
  const worn = () => screen.getByRole("button").textContent;
  const as = (name: string) => `${pack(name).design} ${pack(name).scene}`;

  it("is what the page wears until the server draws it again", async () => {
    const served = siteLookOf(wearing("Mariana"), []);
    const next = siteLookOf(wearing("Terminal"), []);
    const { rerender } = render(tree(served, next));
    expect(worn()).toBe(as("Mariana"));
    await userEvent.click(screen.getByRole("button"));
    expect(worn()).toBe(as("Terminal"));
    // Drawn again on this side alone, it stays.
    rerender(tree(served, next));
    expect(worn()).toBe(as("Terminal"));
    rerender(tree(siteLookOf(wearing("Outrun"), []), next));
    expect(worn()).toBe(as("Outrun"));
  });

  it("goes by the day and night schedule, and offers visitors the gallery's themes", () => {
    const look = siteLookOf(
      wearing("Mariana", { themeSchedule: { ...settings.themeSchedule, enabled: true, mode: "fixed", dayStart: "00:00", nightStart: "00:01", day: "", night: "t-den" } }),
      [den, { builtin: "Outrun", key: packKey(pack("Outrun")), hidden: true }]
    );
    expect(look.schedule?.night).toMatchObject({ design: den.design, scene: den.scene });
    expect(look.schedule?.day.design).toBe(pack("Mariana").design);
    expect(look.defaultTheme).toBe(look.schedule?.[look.schedule.phase]);
    expect(look.packs.map((p) => p.name)).toContain("Den");
    expect(look.packs.map((p) => p.name)).not.toContain("Outrun");
  });
});
