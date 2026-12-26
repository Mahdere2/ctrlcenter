import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PrefsProvider, type DefaultTheme } from "@/components/PrefsProvider";
import { ConfirmProvider } from "@/components/admin/Confirm";
import { siteLookOf } from "@/components/prefs/siteLook";
import { ACCOUNT_MARK_KEY } from "@/lib/account-prefs-keys";
import { ACTIVE_THEME_KEY, STATUS_KEY, THEMES_KEY, encodeThemeCode, type CustomTheme } from "@/lib/prefs";
import { configSchema } from "@/lib/schema";
import { withDefaultTheme } from "@/lib/site-theme";
import { SAFE_SEMANTIC, THEME_PACKS } from "@/lib/theme";
import ThemeBuilder from "../ThemeBuilder";

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: () => {} }),
}));

// What Undo and Save do to a look that was changed, and what's asked before
// either loses something (#1270, #1353): a change was lost with no question,
// a question came where nothing was, and the editor named the wrong look.
const DEFAULT_THEME: DefaultTheme = { mode: "dark", design: "glass", scene: "aurora", font: "jakarta", accentFrom: "#a5f3fc", accentTo: "#4ade80" };
const LAGOON = {
  id: "t1",
  name: "Lagoon",
  design: "flat",
  scene: "dots",
  font: "inter",
  dark: { background: "#000000", foreground: "#ffffff", accentFrom: "#a78bfa", accentTo: "#22d3ee" },
  light: { background: "#ffffff", foreground: "#000000", accentFrom: "#a78bfa", accentTo: "#22d3ee" },
};
const HARBOR = { ...LAGOON, id: "t2", name: "Harbor", scene: "none" };
const pack = (name: string) => THEME_PACKS.find((p) => p.name === name)!;
// The site with one of its themes as the default, as the server gives it.
const siteWearing = (name: string): DefaultTheme => {
  const { settings } = configSchema.parse({});
  return siteLookOf({ ...settings, theme: { ...withDefaultTheme(settings.theme, pack(name), THEME_PACKS), mode: "dark" } }, []).defaultTheme;
};

type User = ReturnType<typeof userEvent.setup>;
const mount = (defaultTheme = DEFAULT_THEME, account?: { id: string; name: string }, packs = THEME_PACKS) =>
  render(
    <PrefsProvider defaults={{ timezone: "UTC", latitude: 0, longitude: 0, units: "metric" }} weatherEnabled={false} defaultTheme={defaultTheme} packs={packs} account={account}>
      <ConfirmProvider>
        <ThemeBuilder packs={packs} />
      </ConfirmProvider>
    </PrefsProvider>
  );
const again = (defaultTheme = DEFAULT_THEME) => {
  cleanup();
  mount(defaultTheme);
};
const stored = (key: string) => JSON.parse(localStorage.getItem(key.startsWith("ctrlcenter:") ? key : `ctrlcenter:${key}`) ?? "null");
const keep = (...themes: object[]) => localStorage.setItem(THEMES_KEY, JSON.stringify(themes));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const group = (name: string) => within(screen.getByRole("group", { name }));
const site = () => group("The site's themes");
const yours = () => group("Your themes");
const look = (mode: string) => within(screen.getAllByRole("group", { name: /^(Theme for|Editing): which look/ })[0]).getByRole("button", { name: mode });
const palette = (user: User, name: string) => user.click(group("Palettes").getByRole("button", { name }));
const background = (value: string) => fireEvent.change(screen.getByLabelText("Background"), { target: { value } });
const font = async (user: User, name: RegExp) => {
  await user.click(screen.getByRole("tab", { name: "Font" }));
  await user.click(screen.getAllByRole("button", { name })[0]);
};
const asked = () => screen.queryByRole("alertdialog");
const ask = () => within(screen.getByRole("alertdialog"));
const undo = () => screen.queryByRole("button", { name: "Undo the changes" });
const bothMariana = async (user: User) => {
  for (const mode of ["light", "dark"]) {
    await user.click(look(mode));
    await user.click(site().getByRole("button", { name: /^Mariana/ }));
  }
};
// What's kept here of a look, but for the themes saved.
const chosen = () => Object.entries(localStorage).filter(([k, v]) => k !== THEMES_KEY && v !== "null" && !/^\{"dark":null,"light":null\}$/.test(v)).map(([k]) => k);

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("style");
  document.documentElement.className = "";
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;
});

// Signed in, with the account's copy as another device leaves it: this page
// asks for it when it's come back to (#1110).
describe("with another device", () => {
  let account: Record<string, string>;
  const signedIn = () => {
    account = { ...localStorage };
    window.__ccAccountPrefs = { id: "sam", values: { ...account }, state: "ok" };
    localStorage.setItem(ACCOUNT_MARK_KEY, "sam");
    return mount(DEFAULT_THEME, { id: "sam", name: "Sam" });
  };
  const arrives = async (key: string, value: unknown) => {
    account[key] = typeof value === "string" ? value : JSON.stringify(value);
    vi.setSystemTime(Date.now() + 20_000);
    act(() => void window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(localStorage.getItem(key)).toBe(account[key]));
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit = {}) => {
        if (!init.method) return Response.json({ values: account, changed: null });
        for (const [k, v] of Object.entries(JSON.parse(String(init.body)).values as Record<string, string | null>)) {
          if (v === null) delete account[k];
          else account[k] = v;
        }
        return Response.json({ ok: true });
      })
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete window.__ccAccountPrefs;
  });

  it("keeps a theme saved there while a question here was open", async () => {
    const user = userEvent.setup();
    keep(LAGOON);
    signedIn();
    await user.click(button("Paste a code"));
    await user.click(screen.getByRole("textbox", { name: "Theme code" }));
    await user.paste(encodeThemeCode({ ...LAGOON, name: "Reef", wallpaper: { src: "https://pictures.example/sea.jpg" } } as unknown as CustomTheme));
    await user.click(button("Apply"));
    await arrives(THEMES_KEY, [LAGOON, HARBOR]);
    await user.click(ask().getByRole("button", { name: "Use it" }));
    expect(stored(THEMES_KEY).map((t: CustomTheme) => t.name)).toEqual(["Lagoon", "Harbor", "Reef"]);
    yours().getByRole("button", { name: /^Harbor/ });
  });

  it("asks before Undo drops a change made there while the editor was open, and not over one made just now", async () => {
    const user = userEvent.setup();
    keep(LAGOON);
    signedIn();
    await user.click(yours().getByRole("button", { name: /^Lagoon/ }));
    await waitFor(() => expect(account[ACTIVE_THEME_KEY]).toBe(localStorage.getItem(ACTIVE_THEME_KEY)), { timeout: 3000 });
    await user.click(button("Edit Lagoon"));
    background("#123456");
    // Nothing of the look's: what was changed here is as fresh as it was.
    await arrives("ctrlcenter:favorites", ["plex"]);
    await user.click(undo()!);
    expect(asked()).toBeNull();
    screen.getByText(/^Dark and light: Lagoon\./);
    await waitFor(() => expect(account[ACTIVE_THEME_KEY]).toBe(localStorage.getItem(ACTIVE_THEME_KEY)), { timeout: 3000 });
    await arrives("ctrlcenter:font", { dark: "lora", light: "inter" });
    await screen.findByText("Changed, not saved yet");
    await user.click(undo()!);
    ask().getByText(/^Your dark look has changes that aren't saved as a theme/);
    await user.click(ask().getByRole("button", { name: "Cancel" }));
    expect(stored("font").dark).toBe("lora");
  });
});

describe("a palette taken off a look that was changed too", () => {
  it.each(["at once", "after a reload"])("leaves a look that's asked about before another theme replaces it, %s", async (when) => {
    const user = userEvent.setup();
    keep(LAGOON);
    mount();
    await user.click(yours().getByRole("button", { name: /^Lagoon/ }));
    await user.click(button("Edit Lagoon"));
    await palette(user, "Fjord");
    await font(user, /^Lora/);
    await user.click(button("Close the editor"));
    if (when === "after a reload") again();
    await user.click(await screen.findByRole("button", { name: "Edit Lagoon" }));
    await user.click(undo()!);
    screen.getByText(/^Dark: Lagoon with changes · Light: Lagoon\./);
    await user.click(site().getByRole("button", { name: /^Bloom/ }));
    ask().getByText(/^Your dark look is Lagoon with changes that aren't saved as a theme/);
  });

  it("asks about the look that isn't on screen too", async () => {
    const user = userEvent.setup();
    keep(LAGOON, HARBOR);
    mount();
    await user.click(yours().getByRole("button", { name: /^Lagoon/ }));
    await user.click(button("Edit Lagoon"));
    await palette(user, "Fjord");
    await user.click(look("light"));
    await font(user, /^Lora/);
    await user.click(look("dark"));
    await user.click(undo()!);
    await user.click(yours().getByRole("button", { name: /^Harbor/ }));
    ask().getByText(/^Your light look is Lagoon with changes that aren't saved as a theme/);
  });

  it("doesn't ask where all that was changed came off with it", async () => {
    const user = userEvent.setup();
    keep(LAGOON);
    mount();
    await user.click(yours().getByRole("button", { name: /^Lagoon/ }));
    const before = stored("activeTheme");
    await user.click(button("Edit Lagoon"));
    await palette(user, "Fjord");
    background("#123456");
    await user.click(undo()!);
    expect(asked()).toBeNull();
    expect(stored("activeTheme")).toEqual(before);
    await user.click(site().getByRole("button", { name: /^Bloom/ }));
    expect(asked()).toBeNull();
  });
});

describe("the color-blind safe colors", () => {
  const safe = () => button("Color-blind safe");

  it("go off where they're the site's own look's", async () => {
    const user = userEvent.setup();
    mount({ ...DEFAULT_THEME, status: SAFE_SEMANTIC.dark, statusLight: SAFE_SEMANTIC.light });
    await user.click(button("Edit the site's look"));
    expect(safe().getAttribute("aria-pressed")).toBe("true");
    await user.click(safe());
    expect(safe().getAttribute("aria-pressed")).toBe("false");
    expect(document.documentElement.style.getPropertyValue("--status-up")).toBe("");
    // And on again, and off, however often.
    await user.click(safe());
    expect(safe().getAttribute("aria-pressed")).toBe("true");
    await user.click(safe());
    expect(safe().getAttribute("aria-pressed")).toBe("false");
    await user.click(undo()!);
    expect(safe().getAttribute("aria-pressed")).toBe("true");
    expect(chosen()).toEqual([]);
  });

  it("come off both looks, and the icons with them, once the page was left and come back to", async () => {
    const user = userEvent.setup();
    mount();
    await bothMariana(user);
    const before = [stored("status"), stored("icons")];
    await user.click(button("Edit Mariana"));
    await user.click(safe());
    await user.click(screen.getByRole("tab", { name: "Icons" }));
    await user.click(within(screen.getByRole("tabpanel")).getAllByRole("button").find((b) => b.getAttribute("aria-pressed") === "false")!);
    again();
    await user.click(await screen.findByRole("button", { name: "Edit Mariana" }));
    screen.getByText("Changed in dark and light");
    await user.click(undo()!);
    // Said of the other look too, as it's changed with this one.
    ask().getByText(/Undo makes it Mariana again, as the site has it\. Your light look's status colors and icons go back to what they were too\.$/);
    await user.click(ask().getByRole("button", { name: "Undo the changes" }));
    screen.getByText(/^Dark and light: Mariana\./);
    expect([stored("status"), stored("icons")]).toEqual(before);
  });

  // #1371: the palette's own were left on the other look.
  it("give back what was there before them, put on again over a palette they were under", async () => {
    const user = userEvent.setup();
    mount();
    await bothMariana(user);
    fireEvent.change(await user.click(button("Edit Mariana")).then(() => screen.getByLabelText("Up color")), { target: { value: "#004400" } });
    const before = stored("status");
    await user.click(safe());
    await user.click(button(/^Build a palette/));
    const { dark, light } = stored("status");
    expect(light).not.toEqual(before.light);
    expect(safe().getAttribute("aria-pressed")).toBe("false");
    await user.click(safe());
    // Off again, the palette has its own.
    await user.click(safe());
    expect(stored("status")).toMatchObject({ dark, light });
    await user.click(safe());
    await user.click(undo()!);
    if (asked()) await user.click(ask().getByRole("button", { name: "Undo the changes" }));
    screen.getByText(/^Dark and light: Mariana\./);
    expect(stored("status").light).toEqual(before.light);
  });

  it("bring back colors picked by hand after a reload too", async () => {
    const user = userEvent.setup();
    mount();
    await bothMariana(user);
    await user.click(button("Edit Mariana"));
    fireEvent.change(screen.getByLabelText("Up color"), { target: { value: "#004400" } });
    const before = stored("status");
    await user.click(safe());
    // An older version reads the colors as they are, and nothing else.
    expect(stored(STATUS_KEY)).toMatchObject({ dark: SAFE_SEMANTIC.dark, light: SAFE_SEMANTIC.light });
    again();
    await user.click(await screen.findByRole("button", { name: "Edit Mariana" }));
    await user.click(safe());
    expect(stored("status")).toEqual(before);
  });
});

describe("one of yours, with another theme on for the other look", () => {
  const lagoonAndBloom = async (user: User) => {
    keep(LAGOON);
    mount();
    await user.click(yours().getByRole("button", { name: /^Lagoon/ }));
    await user.click(look("light"));
    await user.click(site().getByRole("button", { name: /^Bloom/ }));
    await user.click(look("dark"));
    await user.click(button("Edit Lagoon"));
  };
  const light = () => [stored("activeTheme").light, stored("design").light, stored("font")?.light];

  it("isn't called changed, and says which is on there", async () => {
    const user = userEvent.setup();
    await lagoonAndBloom(user);
    screen.getByText("As you saved it. Light has Bloom on.");
    expect(undo()).toBeNull();
    await user.click(look("light"));
    screen.getByText("Light has Bloom on, so a change here is to that.");
    expect(undo()).toBeNull();
  });

  // Its half of the other look could be reached nowhere (#1324's try-out).
  it("goes on there with a press, and asks first where that look would be lost", async () => {
    const user = userEvent.setup();
    await lagoonAndBloom(user);
    await user.click(look("light"));
    await user.click(button("Use Lagoon in light"));
    expect(asked()).toBeNull();
    screen.getByText("As you saved it");
    expect(stored("activeTheme").light).toEqual(LAGOON.light);
    expect(screen.queryByRole("button", { name: "Use Lagoon in light" })).toBeNull();
    // Bloom with a change of its own, which is kept nowhere.
    await user.click(site().getByRole("button", { name: /^Bloom/ }));
    background("#fafafa");
    await user.click(button("Close the editor"));
    await user.click(look("dark"));
    await user.click(button("Edit Lagoon"));
    await user.click(look("light"));
    await user.click(button("Use Lagoon in light"));
    expect(asked()!.textContent).toMatch(/Bloom with changes that aren't saved as a theme/);
    await user.click(within(asked()!).getByRole("button", { name: "Cancel" }));
    expect(stored("activeTheme").light.background).toBe("#fafafa");
  });

  it("goes back with Undo in its own look alone, with nothing asked", async () => {
    const user = userEvent.setup();
    await lagoonAndBloom(user);
    const bloom = light();
    background("#123456");
    screen.getByText("Changed, not saved yet. Light has Bloom on.");
    // From the other look too, whose own theme stays.
    await user.click(look("light"));
    screen.getByText(/^Changed in dark, on your pages now\./);
    await user.click(undo()!);
    expect(asked()).toBeNull();
    screen.getByText(/^Dark: Lagoon · Light: Bloom\./);
    expect(stored("activeTheme").dark).toEqual(LAGOON.dark);
    expect(light()).toEqual(bloom);
  });

  it("is saved in its own look alone, and keeps the other as it has it", async () => {
    const user = userEvent.setup();
    await lagoonAndBloom(user);
    const [before] = [stored(THEMES_KEY)[0]];
    const bloom = light();
    background("#123456");
    await font(user, /^Lora/);
    screen.getByText(/Not saved in the theme\. Light has another look on, so Save is for dark alone\.$/);
    await user.click(button("Save"));
    const [after] = stored(THEMES_KEY);
    expect(after).toMatchObject({ id: "t1", name: "Lagoon", font: "lora", dark: { background: "#123456" }, design: before.design, light: before.light, designLight: "flat", sceneLight: "dots", fontLight: "inter" });
    screen.getByText(/^Dark: Lagoon · Light: Bloom\./);
    expect(light()).toEqual(bloom);
    screen.getByText("As you saved it. Light has Bloom on.");
    // And after a reload.
    again();
    await screen.findByText(/^Dark: Lagoon · Light: Bloom\./);
  });

  it("takes a palette off both looks, as it went on both", async () => {
    const user = userEvent.setup();
    await lagoonAndBloom(user);
    const before = stored("activeTheme");
    await palette(user, "Fjord");
    await font(user, /^Lora/);
    await user.click(undo()!);
    expect(asked()).toBeNull();
    screen.getByText(/^Dark: Lagoon · Light: Bloom\./);
    expect(stored("activeTheme")).toEqual(before);
  });
});

describe("Undo, for one look alone", () => {
  it("says so where the other's palette had nothing to do with it", async () => {
    const user = userEvent.setup();
    mount();
    await bothMariana(user);
    await user.click(button("Edit Mariana"));
    await palette(user, "Fjord");
    await user.click(site().getByRole("button", { name: /^Bloom/ }));
    await font(user, /^Lora/);
    screen.getByText(/^Changed, on your pages now\./);
    await user.click(undo()!);
    screen.getByText(/^Dark: Bloom · Light: Mariana in Fjord colors\./);
  });

  it("leaves the other's safe colors where they went on before this theme did", async () => {
    const user = userEvent.setup();
    mount();
    await bothMariana(user);
    await user.click(button("Edit Mariana"));
    await user.click(button("Color-blind safe"));
    await user.click(site().getByRole("button", { name: /^Bloom/ }));
    await user.click(ask().getByRole("button", { name: "Use it" }));
    await font(user, /^Lora/);
    screen.getByText(/^Changed, on your pages now\./);
    await user.click(undo()!);
    screen.getByText(/^Dark: Bloom · Light: Mariana with changes\./);
    expect(stored("status").light).toEqual(SAFE_SEMANTIC.light);
  });
});

describe("the site's own look, where it's one of its themes", () => {
  it("is followed again once a density put over it is undone", async () => {
    const user = userEvent.setup();
    const ledger = siteWearing("Ledger");
    mount(ledger);
    await user.click(button("Edit Ledger"));
    await user.click(screen.getByRole("tab", { name: "Font" }));
    await user.click(group("Density").getByRole("button", { name: "Spacious" }));
    for (const reload of [false, true]) {
      if (reload) {
        await user.click(group("Density").getByRole("button", { name: "Spacious" }));
        again(ledger);
        await user.click(await screen.findByRole("button", { name: "Edit Ledger" }));
        await user.click(screen.getByRole("tab", { name: "Font" }));
      }
      await user.click(undo()!);
      if (reload) await user.click(ask().getByRole("button", { name: "Undo the changes" }));
      expect(chosen()).toEqual([]);
    }
  });

  // The pickers had the app's own colors, and changing one of them stored
  // the other: Outrun's text went from pale pink to near white.
  it("has its own colors in the pickers, and keeps the others when one is changed", async () => {
    const user = userEvent.setup();
    const outrun = pack("Outrun");
    const served = { ...siteWearing("Outrun"), accentFromLight: "#aa0055", accentToLight: "#0055aa" };
    mount(served);
    await user.click(button(/^Edit /));
    const well = (name: string) => screen.getByLabelText<HTMLInputElement>(name).value;
    for (const mode of ["dark", "light"] as const) {
      await user.click(look(mode));
      expect([well("Background"), well("Text & surfaces")]).toEqual([outrun[mode].background, outrun[mode].foreground]);
    }
    background("#fafafa");
    expect(stored("activeTheme").light).toEqual({ background: "#fafafa", foreground: outrun.light.foreground, accentFrom: "#aa0055", accentTo: "#0055aa" });
    await user.click(look("dark"));
    background("#101010");
    expect(stored("activeTheme").dark).toEqual({ ...outrun.dark, background: "#101010" });
  });
});

describe("a density chosen in another tab since this one was opened", () => {
  // Each change writes both looks, from what this tab had of them.
  const SPACIOUS = JSON.stringify({ dark: "spacious", light: "spacious" });
  it("is still the reader's after a theme that has none, and after Undo", async () => {
    const user = userEvent.setup();
    mount(siteWearing("Outrun"));
    localStorage.setItem("ctrlcenter:density", SPACIOUS);
    await user.click(site().getByRole("button", { name: /^Mariana/ }));
    expect(stored("density")).toMatchObject({ dark: "spacious", light: "spacious" });
    cleanup();
    localStorage.clear();
    mount(siteWearing("Outrun"));
    await user.click(button("Edit Outrun"));
    background("#101010");
    localStorage.setItem("ctrlcenter:density", SPACIOUS);
    await user.click(undo()!);
    expect(stored("density")).toMatchObject({ dark: "spacious", light: "spacious" });
  });
  it("comes back when a theme with its own goes, one of the site's or a saved one", async () => {
    const user = userEvent.setup();
    keep({ ...LAGOON, density: "compact", densityLight: "compact" });
    mount();
    for (const [theme, density] of [[() => site().getByRole("button", { name: /^Ledger/ }), "compact"], [() => yours().getByRole("button", { name: /^Lagoon/ }), "compact"]] as const) {
      localStorage.setItem("ctrlcenter:density", SPACIOUS);
      await user.click(theme());
      expect(stored("density").dark).toBe(density);
      await user.click(site().getByRole("button", { name: /^Mariana/ }));
      expect(stored("density").dark).toBe("spacious");
    }
  });
});

describe("a theme saved in another tab since this one was opened", () => {
  it.each(["Update", "Delete"])("is still there after %s", async (what) => {
    const user = userEvent.setup();
    keep(LAGOON);
    mount();
    await user.click(yours().getByRole("button", { name: /^Lagoon/ }));
    if (what === "Delete") {
      await user.click(button("Edit Lagoon"));
      await user.click(button("Delete"));
    } else {
      await user.click(site().getByRole("button", { name: /^Mariana/ }));
      await user.click(button("Edit Mariana"));
      fireEvent.change(screen.getByRole("textbox", { name: "Name for your theme" }), { target: { value: "Lagoon" } });
      await user.click(button("Save as my theme"));
    }
    keep(LAGOON, HARBOR);
    await user.click(ask().getByRole("button", { name: what }));
    expect(stored(THEMES_KEY).map((t: CustomTheme) => t.name)).toEqual(what === "Delete" ? ["Harbor"] : ["Lagoon", "Harbor"]);
    yours().getByRole("button", { name: /^Harbor/ });
  });

  // #1371: the last one saved took the other's place, and nothing said so.
  const names = () => stored(THEMES_KEY).map((t: CustomTheme) => `${t.id === "t1" ? "t1" : "new"} ${t.name} ${t.dark.background}`);
  const changeLagoon = async (user: User) => {
    keep(LAGOON);
    mount();
    await user.click(yours().getByRole("button", { name: /^Lagoon/ }));
    await user.click(button("Edit Lagoon"));
    background("#101010");
  };
  it("is kept beside this one's where that very theme was changed there, and said", async () => {
    const user = userEvent.setup();
    await changeLagoon(user);
    keep({ ...LAGOON, dark: { ...LAGOON.dark, background: "#202020" } });
    await user.click(button("Save"));
    expect(names()).toEqual(["t1 Lagoon #202020", "new Lagoon 2 #101010"]);
    // Its editor goes on with the one saved here, which is the one that's on.
    const editor = screen.getByRole("region", { name: "Editing Lagoon 2" });
    within(editor).getByText("“Lagoon” was changed in another tab, so it's kept as it is there, and yours is saved beside it as “Lagoon 2”");
    expect(yours().getByRole("button", { name: /^Lagoon 2/ }).getAttribute("aria-pressed")).toBe("true");
    // Saved again, it's over itself.
    background("#303030");
    await user.click(button("Save"));
    expect(names()).toEqual(["t1 Lagoon #202020", "new Lagoon 2 #303030"]);
  });
  // The rename takes the list as it's stored, and Save thought it had seen it.
  it("is kept beside this one's after a rename here too", async () => {
    const user = userEvent.setup();
    await changeLagoon(user);
    keep({ ...LAGOON, dark: { ...LAGOON.dark, background: "#202020" } });
    await user.click(button("Rename"));
    const field = screen.getByRole("textbox", { name: "Rename Lagoon" });
    fireEvent.change(field, { target: { value: "Cove" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await user.click(button("Save"));
    expect(names()).toEqual(["t1 Cove #202020", "new Cove 2 #101010"]);
  });
  it("is saved over where nothing would be lost: the same change, or another name", async () => {
    const user = userEvent.setup();
    await changeLagoon(user);
    keep({ ...LAGOON, dark: { ...LAGOON.dark, background: "#101010" } });
    await user.click(button("Save"));
    expect(names()).toEqual(["t1 Lagoon #101010"]);
    cleanup();
    localStorage.clear();
    await changeLagoon(user);
    keep({ ...LAGOON, name: "Reef" });
    await user.click(button("Save"));
    expect(names()).toEqual(["t1 Reef #101010"]);
  });
  it("keeps the half changed there where only the other is saved here", async () => {
    const user = userEvent.setup();
    await changeLagoon(user);
    await user.click(look("light"));
    await user.click(site().getByRole("button", { name: /^Mariana/ }));
    await user.click(button("Close the editor"));
    await user.click(button("Edit Lagoon"));
    keep({ ...LAGOON, light: { ...LAGOON.light, background: "#efefef" } });
    await user.click(button("Save"));
    expect(names()).toEqual(["t1 Lagoon #101010"]);
    expect(stored(THEMES_KEY)[0].light.background).toBe("#efefef");
  });
});

describe("where the browser won't store any more", () => {
  afterEach(() => void vi.restoreAllMocks());
  it("keeps one of yours on the page that couldn't be deleted, and says so", async () => {
    const user = userEvent.setup();
    keep(LAGOON);
    mount();
    await user.click(yours().getByRole("button", { name: /^Lagoon/ }));
    await user.click(button("Edit Lagoon"));
    await user.click(button("Delete"));
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await user.click(ask().getByRole("button", { name: "Delete" }));
    yours().getByRole("button", { name: /^Lagoon/ });
    within(screen.getByRole("region", { name: "Editing Lagoon" })).getByText(/^Couldn't delete it: your browser is blocking storage/);
    expect(screen.queryByText(/^Deleted/)).toBeNull();
  });
});

// #1371: a density set in the theme builder was the reader's own from then
// on, so the next theme with none was worn at it.
describe("a density set in the theme builder", () => {
  const OWN = "ctrlcenter:density";
  const painted = () => document.documentElement.style.getPropertyValue("--density");
  // Mariana, which has no density, for someone who has their own.
  const inCompact = async (user: User) => {
    mount();
    await bothMariana(user);
    localStorage.setItem(OWN, JSON.stringify({ dark: "compact", light: "compact" }));
    again();
  };
  const set = async (user: User, name: string) => {
    await user.click(screen.getByRole("tab", { name: "Font" }));
    await user.click(group("Density").getByRole("button", { name }));
  };

  it("goes with the look it was set in, and the reader's own is back", async () => {
    const user = userEvent.setup();
    await inCompact(user);
    await user.click(button("Edit Mariana"));
    await set(user, "Spacious");
    expect(painted()).toBe("1.15");
    screen.getByText(/^Changed, on your pages now\./);
    await user.click(undo()!);
    expect([painted(), stored(OWN)]).toEqual(["0.85", { dark: "compact", light: "compact" }]);
    await set(user, "Spacious");
    await user.click(site().getByRole("button", { name: /^Bloom/ }));
    expect([painted(), stored(OWN)]).toEqual(["0.85", { dark: "compact", light: "compact" }]);
  });

  it("isn't a change once it's as it was", async () => {
    const user = userEvent.setup();
    await inCompact(user);
    await user.click(button("Edit Mariana"));
    await set(user, "Spacious");
    await set(user, "Compact");
    screen.getByText(/^Dark and light: Mariana\./);
    expect(undo()).toBeNull();
  });

  it("is told apart from the reader's own as Use the site's theme says what goes", async () => {
    const user = userEvent.setup();
    const asks = async () => {
      await user.click(button("Use the site's theme"));
      const said = ask().getByText(/^Returns the colors/).textContent;
      await user.click(ask().getByRole("button", { name: "Cancel" }));
      return said;
    };
    await inCompact(user);
    expect(await asks()).toMatch(/with them\. Your own density, Compact, goes back to the site's too\.$/);
    // A theme's stands in for it, and it's still theirs that goes.
    await user.click(button("Edit Mariana"));
    await set(user, "Spacious");
    expect(await asks()).toMatch(/Your own density, Compact, goes back to the site's too\.$/);
    localStorage.setItem(OWN, JSON.stringify({ dark: "compact", light: null }));
    again();
    expect(await asks()).toMatch(/Your own density goes back to the site's too\./);
    localStorage.setItem(OWN, JSON.stringify({ dark: "comfortable", light: null }));
    again();
    expect(await asks()).not.toContain("Your own density");
  });

  // Over a site's look that's none of its themes, a density alone was "your
  // own look", which a theme's tile warned of losing.
  it("isn't a look to lose, for someone who has only their own over the site's", async () => {
    const user = userEvent.setup();
    localStorage.setItem(OWN, JSON.stringify({ dark: "compact", light: "compact" }));
    mount({ ...DEFAULT_THEME, background: "#101820", foreground: "#f0f0f0" });
    await user.click(site().getByRole("button", { name: /^Bloom/ }));
    expect(screen.queryByRole("alertdialog") ?? screen.queryByRole("dialog")).toBeNull();
    expect(painted()).toBe("0.85");
  });
});

// A copy of a site's theme is that theme but for what's changed in it, so it
// went by the site's name, with no Undo and no Save, once it was changed in
// its density alone, or back to what it was a copy of.
describe("a copy of one of the site's themes", () => {
  const copy = async (user: User) => {
    mount();
    await user.click(site().getByRole("button", { name: /^Mariana/ }));
    await user.click(button("Edit Mariana"));
    fireEvent.change(screen.getByRole("textbox", { name: "Name for your theme" }), { target: { value: "Mine" } });
    await user.click(button("Save as my theme"));
  };
  const pressed = (tile: HTMLElement) => tile.getAttribute("aria-pressed");

  it("is still yours with another density, and has its Undo and Save", async () => {
    const user = userEvent.setup();
    await copy(user);
    await user.click(screen.getByRole("tab", { name: "Font" }));
    await user.click(group("Density").getByRole("button", { name: "Compact" }));
    screen.getByText(/^Dark: Mine with changes · Light: Mine\./);
    screen.getByText("Changed, not saved yet");
    expect(pressed(site().getByRole("button", { name: /^Mariana/ }))).toBe("false");
    again();
    await user.click(await screen.findByRole("button", { name: "Edit Mine" }));
    screen.getByText("Changed, not saved yet");
    await user.click(button("Save"));
    expect(stored(THEMES_KEY)[0]).toMatchObject({ name: "Mine", density: "compact" });
    screen.getByText(/^Dark and light: Mine\./);
  });

  it("isn't asked about in a palette's colors either, as nothing of it would be lost", async () => {
    const user = userEvent.setup();
    await copy(user);
    await user.click(screen.getByRole("tab", { name: "Font" }));
    await user.click(group("Density").getByRole("button", { name: "Compact" }));
    await user.click(screen.getByRole("tab", { name: "Colors" }));
    await palette(user, "Fjord");
    screen.getByText("Changed in dark and light, in Fjord colors, not saved yet");
    await user.click(site().getByRole("button", { name: /^Bloom/ }));
    expect(asked()).toBeNull();
  });

  it("is still yours where it's changed to just what another is", async () => {
    const user = userEvent.setup();
    keep(LAGOON, { ...LAGOON, id: "t3", name: "Lagoon in Lora", font: "lora", fontLight: "lora" });
    mount();
    await user.click(yours().getByRole("button", { name: /^Lagoon Edit|^Lagoon$/ }));
    await user.click(button("Edit Lagoon"));
    await font(user, /^Lora/);
    screen.getByText(/^Dark: Lagoon with changes · Light: Lagoon\./);
    await user.click(undo()!);
    // Nothing to lose, though: a press of the other has it back.
    await font(user, /^Lora/);
    await user.click(site().getByRole("button", { name: /^Bloom/ }));
    expect(asked()).toBeNull();
  });
});

// The rest of the second try-out's small ones (#1353).
describe("what the builder says", () => {
  it("names both looks where Undo would lose changes in both", async () => {
    const user = userEvent.setup();
    keep(LAGOON);
    mount();
    await user.click(yours().getByRole("button", { name: /^Lagoon/ }));
    await user.click(button("Edit Lagoon"));
    background("#123456");
    await user.click(button("Close the editor"));
    await user.click(button("Edit Lagoon"));
    await user.click(look("light"));
    background("#fafafa");
    await user.click(undo()!);
    ask().getByText("Your dark and light looks have changes that aren't saved as a theme, so they can't be recovered. Undo makes them “Lagoon” again, as you saved it.");
  });

  it("warns of a look that Use the site's theme would lose, and of which", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(site().getByRole("button", { name: /^Mariana/ }));
    const toSite = async () => {
      await user.click(button("Use the site's theme"));
      return screen.getByRole("alertdialog").textContent;
    };
    expect(await toSite()).not.toContain("recovered");
    await user.click(ask().getByRole("button", { name: "Cancel" }));
    await user.click(button("Edit Mariana"));
    background("#123456");
    expect(await toSite()).toContain("Your dark look is Mariana with changes that aren't saved as a theme, and can't be recovered once replaced.");
  });

  it("stops saying what came of one theme once another is put on, and says what's wrong as wrong", async () => {
    const user = userEvent.setup();
    keep(LAGOON, HARBOR);
    mount();
    await user.click(yours().getByRole("button", { name: /^Harbor/ }));
    await user.click(button("Edit Harbor"));
    await user.click(button("Delete"));
    await user.click(ask().getByRole("button", { name: "Delete" }));
    expect(screen.getByText("Deleted “Harbor”.").className).not.toContain("text-status-down");
    await user.click(site().getByRole("button", { name: /^Mariana/ }));
    expect(screen.queryByText("Deleted “Harbor”.")).toBeNull();
    await user.click(button("Paste a code"));
    await user.type(screen.getByRole("textbox", { name: "Theme code" }), "xyz{Enter}");
    expect(screen.getByText(/^That isn't a theme code\./).className).toContain("text-status-down");
    await user.click(yours().getByRole("button", { name: /^Lagoon/ }));
    expect(screen.queryByText(/^That isn't a theme code\./)).toBeNull();
  });
});

// #1381: put on in 3.8, which didn't keep whose look it was, Bloom has the card
// it had then. It's told by its colors, so it was "your own look" as soon as
// those were changed, with no way back.
describe("a theme put on before an update gave it another card", () => {
  const both = (v: unknown) => ({ dark: v, light: v });
  const wear = (more: Record<string, unknown> = {}) => {
    const { dark, light, scene } = pack("Bloom");
    const parts = { activeTheme: { dark, light }, design: both("aero"), scene: both(scene), tune: both("none"), status: both("none"), wallpaper: both({ src: "" }), ...more };
    for (const [k, v] of Object.entries(parts)) localStorage.setItem(`ctrlcenter:${k}`, JSON.stringify(v));
  };
  const editing = async (user: User) => {
    mount();
    await user.click(await screen.findByRole("button", { name: "Edit Bloom" }));
  };
  const html = document.documentElement.classList;
  const tile = () => site().getByRole("button", { name: /^Bloom/ });

  // #1381's try-out: it went by "Bloom with changes", and Bloom's own tile
  // warned of losing them.
  it("goes by that theme as it was, and one press has the new one in both looks", async () => {
    const user = userEvent.setup();
    wear();
    mount();
    await screen.findByText(/^Dark and light: Bloom as it was before 3\.9\. Press Bloom again for its new cards and icons, in dark and light\. /);
    expect(tile().getAttribute("aria-pressed")).toBe("true");
    within(tile()).getByText("Yours is from before 3.9");
    await user.click(button("Edit Bloom"));
    screen.getByText("As it was before 3.9. Press its tile for its new cards and icons.");
    expect(screen.queryByRole("button", { name: "Undo the changes" })).toBeNull();
    await user.click(tile());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(html).toContain("design-leaf");
    screen.getByText(/^Dark and light: Bloom\. Press a theme/);
    expect(within(tile()).queryByText("Yours is from before 3.9")).toBeNull();
  });

  it("goes for another theme without a word, as it's nobody's changes", async () => {
    const user = userEvent.setup();
    wear();
    mount();
    await user.click(site().getByRole("button", { name: /^Mariana/ }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // Light still has it, and its own press brings that alone.
    screen.getByText(/^Dark: Mariana · Light: Bloom as it was before 3\.9\. Press a theme/);
  });

  it("is still that theme's under a palette, which comes off it alone", async () => {
    const user = userEvent.setup();
    wear();
    await editing(user);
    await palette(user, "Fjord");
    within(tile()).getByText("In Fjord colors");
    await user.click(button("Undo the changes"));
    expect(html).toContain("design-aero");
    screen.getByText(/^Dark and light: Bloom as it was before 3\.9\./);
  });

  it("goes back to how it was, not on to the new cards, when a change is undone", async () => {
    const user = userEvent.setup();
    wear();
    await editing(user);
    fireEvent.change(screen.getByLabelText("Background"), { target: { value: "#101820" } });
    screen.getByText(/^Dark: Bloom from before 3\.9 with changes · Light: Bloom as it was before 3\.9\./);
    await user.click(button("Undo the changes"));
    expect(html).toContain("design-aero");
    // Another card, too, which was all there was to tell it by.
    await user.click(screen.getByRole("tab", { name: "Design" }));
    await user.click(screen.getByRole("button", { name: /^Clay/ }));
    expect(html).toContain("design-clay");
    await user.click(button("Undo the changes"));
    expect(html).toContain("design-aero");
    // After the new one's been put on, that's what Undo goes back to.
    await user.click(tile());
    await user.click(screen.getByRole("button", { name: /^Clay/ }));
    await user.click(button("Undo the changes"));
    expect(html).toContain("design-leaf");
  });

  it("asks first where the change was there already, and says what it goes back to", async () => {
    const user = userEvent.setup();
    wear();
    await editing(user);
    fireEvent.change(screen.getByLabelText("Background"), { target: { value: "#101820" } });
    cleanup();
    await editing(user);
    await user.click(button("Undo the changes"));
    ask().getByText("Go back to Bloom as it was before 3.9?");
    ask().getByText("Your dark look has changes that aren't saved as a theme, so they can't be recovered. Undo makes it Bloom as it was before 3.9 again.");
    // #1371: Bloom's own tile takes the changes and the earlier cards both, and
    // said neither that nor which look it was.
    await user.click(ask().getByRole("button", { name: "Cancel" }));
    await user.click(tile());
    ask().getByText("Use Bloom?");
    ask().getByText(/^Your dark look is Bloom from before 3\.9 with changes that aren't saved as a theme, .* Bloom now comes with new cards and icons\.$/);
    await user.click(ask().getByRole("button", { name: "Cancel" }));
    // Another theme's has nothing to say of Bloom's.
    await user.click(site().getByRole("button", { name: /^Mariana/ }));
    expect(ask().queryByText(/new cards/)).toBeNull();
  });

  // The review of #1381: a new accent alone left "your own look", with
  // nothing to go back to.
  it("goes back there from a new accent too, alone or Solid", async () => {
    const user = userEvent.setup();
    wear();
    await editing(user);
    const changed = /^Dark: Bloom from before 3\.9 with changes · Light: Bloom as it was before 3\.9\./;
    fireEvent.change(screen.getByLabelText("Accent end color"), { target: { value: "#00ff00" } });
    screen.getByText(changed);
    expect(stored("activeTheme").from.dark).toBe("before:Bloom");
    await user.click(undo()!);
    screen.getByText(/^Dark and light: Bloom as it was before 3\.9\./);
    // Under a palette it's that theme's, and comes back from under it.
    await user.click(button(/^solid/i));
    screen.getByText(changed);
    await palette(user, "Fjord");
    screen.getByText(/^Dark and light: Bloom from before 3\.9 in Fjord colors\./);
    await user.click(undo()!);
    screen.getByText(changed);
    expect(html).toContain("design-aero");
  });

  // Told by its cards and icons, it was the new one's once either had changed
  // and the page was loaded again: dark went on to the new cards, light didn't.
  it.each([
    ["icons", "Icons", /^Large/],
    ["card", "Design", /^Clay/],
  ])("goes back there after a reload, whichever part was changed: %s", async (_, tab, choice) => {
    const user = userEvent.setup();
    wear();
    await editing(user);
    await user.click(screen.getByRole("tab", { name: tab }));
    await user.click(screen.getAllByRole("button", { name: choice })[0]);
    screen.getByText(/Bloom from before 3\.9 with changes/);
    cleanup();
    await editing(user);
    await user.click(undo()!);
    ask().getByText("Go back to Bloom as it was before 3.9?");
    await user.click(ask().getByRole("button", { name: /^(Undo|Go back)/ }));
    screen.getByText(/^Dark and light: Bloom as it was before 3\.9\./);
    expect(html).toContain("design-aero");
    expect(stored("icons")?.dark ?? null).toBeNull();
  });

  // Made to look like it from the new one, it's someone's own work.
  it("isn't lost without a word where someone made it from the new one", async () => {
    const user = userEvent.setup();
    wear();
    await editing(user);
    await user.click(tile());
    await user.click(screen.getByRole("tab", { name: "Design" }));
    await user.click(screen.getAllByRole("button", { name: /^Aero/ })[0]);
    await user.click(screen.getByRole("tab", { name: "Icons" }));
    await user.click(group("Shape behind icons").getByRole("button", { name: "Standard" }));
    // Drawn as the earlier one now, and named so, but changed all the same.
    within(tile()).getByText("Yours is from before 3.9");
    expect(undo()).not.toBeNull();
    await user.click(site().getByRole("button", { name: /^Mariana/ }));
    ask().getByText(/Bloom with changes that aren't saved as a theme/);
    await user.click(ask().getByRole("button", { name: "Cancel" }));
    await user.click(undo()!);
    expect(html).toContain("design-leaf");
  });

  it("isn't a theme of your own that's come to look like it", async () => {
    const user = userEvent.setup();
    const { dark, light, scene } = pack("Bloom");
    keep({ id: "rb", name: "Rainy", design: "aero", designLight: "aero", scene: "rain", sceneLight: scene, font: "jakarta", fontLight: "jakarta", dark, light });
    mount();
    await user.click(await screen.findByRole("button", { name: /^Edit/ }));
    await user.click(yours().getByRole("button", { name: /^Rainy/ }));
    await user.click(screen.getByRole("tab", { name: "Scene" }));
    await user.click(screen.getByRole("button", { name: /^Petals/ }));
    screen.getByText(/^Dark: Rainy with changes · Light: Rainy\./);
    expect(within(tile()).queryByText("Yours is from before 3.9")).toBeNull();
  });

  // A visitor's first press left dark in one kind of card and light in the
  // other (the second try-out of #1381).
  it("comes in both looks where both follow the site, and says so", async () => {
    const user = userEvent.setup();
    mount({ ...siteWearing("Bloom"), design: "aero", icons: undefined });
    await screen.findByText(/^Dark and light: Bloom as it was before 3\.9\. Press Bloom again for its new cards and icons, in dark and light\. /);
    await user.click(tile());
    screen.getByText(/^Dark and light: Bloom\. /);
  });

  it("is one look's at a time where the other follows the site and this one doesn't", async () => {
    const user = userEvent.setup();
    wear({ activeTheme: { dark: pack("Bloom").dark, light: null }, design: { dark: "aero", light: null }, scene: { dark: pack("Bloom").scene, light: null }, tune: { dark: "none", light: null }, status: { dark: "none", light: null }, wallpaper: { dark: { src: "" }, light: null } });
    mount({ ...siteWearing("Bloom"), design: "aero", icons: undefined });
    await screen.findByText(/^Dark and light: Bloom as it was before 3\.9\. Press Bloom again for its new cards and icons\. /);
    await user.click(tile());
    screen.getByText(/^Dark: Bloom · Light: Bloom as it was before 3\.9\./);
  });

  // Another theme in between, and the theme again, has the new cards: they
  // had no way back but by hand (the second try-out of #1381).
  it("comes back on a press from the new one, in both looks where both have it", async () => {
    const user = userEvent.setup();
    const back = () => screen.queryByRole("button", { name: "Use its look from before 3.9" });
    wear();
    mount();
    await screen.findByText(/^Dark and light: Bloom as it was/);
    expect(back()).toBeNull();
    await user.click(site().getByRole("button", { name: /^Mariana/ }));
    expect(back()).toBeNull();
    await user.click(tile());
    screen.getByText(/^Dark: Bloom · Light: Bloom as it was before 3\.9\./);
    await user.click(back()!);
    screen.getByText(/^Dark and light: Bloom as it was before 3\.9\./);
    expect(html).toContain("design-aero");
    expect(stored("activeTheme").from).toEqual({ dark: "before:Bloom" });
    await waitFor(() => expect(document.activeElement).toBe(button("Edit Bloom")));
    // And both at once.
    await user.click(tile());
    screen.getByText(/^Dark and light: Bloom\. /);
    await user.click(back()!);
    screen.getByText(/^Dark and light: Bloom as it was before 3\.9\./);
    expect(stored("design")).toEqual({ dark: "aero", light: "aero" });
  });

  it("isn't offered for a theme no update changed, or one the admin gave another card since", async () => {
    mount({ ...siteWearing("Bloom"), design: "clay" }, undefined, THEME_PACKS.map((p) => (p.name === "Bloom" ? { ...p, design: "clay" as const } : p)));
    await screen.findByText(/^Dark and light: Bloom\. /);
    expect(screen.queryByRole("button", { name: /before 3\.9/ })).toBeNull();
  });

  it("isn't, where a theme of your own has the same colors", async () => {
    const { dark, light } = pack("Bloom");
    keep({ ...LAGOON, dark, light });
    wear();
    await editing(userEvent.setup());
    fireEvent.change(screen.getByLabelText("Background"), { target: { value: "#101820" } });
    screen.getByText(/has your own look on/);
    expect(stored("activeTheme").from).toBeUndefined();
  });
});
