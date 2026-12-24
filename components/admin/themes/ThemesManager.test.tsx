import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { configSchema, type ThemeEntryConfig } from "@/lib/schema";
import { resolveThemeGallery } from "@/lib/theme";
import { followGallery, galleryPacks } from "@/lib/site-theme";
import type { IconStyle } from "@/lib/icon-style";

// How the site draws icons (#832), which a theme's own start as.
let siteIcons: IconStyle | null = null;

vi.mock("@/components/PrefsProvider", async (original) => ({
  ...(await original<typeof import("@/components/PrefsProvider")>()),
  useLookPrefs: () => ({ surfaceIsLight: false, defaultFontFor: () => "jakarta", defaultHeadingFontFor: () => null, defaultTypographyFor: () => null, ownFontFor: () => "jakarta", ownHeadingFontFor: () => null, ownTypographyFor: () => null, ownDensityFor: () => "comfortable", ownIconsFor: () => siteIcons }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => "/admin/themes",
}));

const { default: AdminShell } = await import("../AdminShell");
const { default: ThemesPage } = await import("../pages/ThemesPage");

// The Themes gallery (#587): compact tiles, each opening the shared in-place
// editor under its own row.
const shipped = resolveThemeGallery([]);
const mariana = shipped.find((r) => r.pack.name === "Mariana")!;

function mount(themes: ThemeEntryConfig[] = [], preset = mariana.key, theme: Record<string, unknown> = {}) {
  const config = configSchema.parse({ settings: { theme: { preset, ...theme } } });
  return render(
    <AdminShell
      initial={{
        apps: [],
        bookmarks: [],
        settings: config.settings,
        widgets: config.widgets,
        boards: config.boards,
        groups: [],
        integrations: [],
        themes,
        twoFactorEnabled: false,
      }}
      account={{ id: "admin", name: "Admin" }}
    >
      <ThemesPage />
    </AdminShell>
  );
}

// What was PUT, oldest first, by address.
let puts: Record<string, unknown[]>;
const lists = () => (puts["/api/themes"] ?? []) as ThemeEntryConfig[][];
// The site's look once the server has stored them: it keeps the site's copy of
// its theme in step, in the same write (lib/config/themes.ts, #937).
const siteLook = (theme: Record<string, unknown> = {}) =>
  lists().reduce(
    (look, list, i, all) => followGallery(look, galleryPacks(all[i - 1] ?? []), galleryPacks(list)),
    configSchema.parse({ settings: { theme: { preset: mariana.key, ...theme } } }).settings.theme
  );
const settingsSaves = () => (puts["/api/settings"] ?? []) as { theme?: Record<string, unknown> }[];
const tiles = () => [...document.querySelectorAll<HTMLElement>("[data-card] [data-row-open]")].map((b) => b.textContent);
const tileOf = (name: string) => screen.getByRole("button", { name: `Edit ${name}` }).closest<HTMLElement>("[data-card]")!;
const editorOf = (name: string) => screen.getByRole("region", { name });

beforeEach(() => {
  puts = {};
  window.localStorage.clear();
  siteIcons = null;
  window.history.replaceState(null, "", "/admin/themes");
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") (puts[url] ??= []).push(JSON.parse(String(init.body)));
      return Response.json({ ok: true });
    })
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("Themes: the gallery (#587)", () => {
  it("shows every theme as a compact tile, with what the site does with it", () => {
    mount();
    expect(tiles()).toEqual(shipped.map((r) => r.pack.name));
    // No editor is open until a tile is pressed.
    expect(screen.queryByRole("region", { name: /^Edit / })).toBeNull();
    within(tileOf("Mariana")).getByText("Site default");
    screen.getByText(/^Site default: Mariana, follows the device · Day and night: off · Visitors can change: everything\./);
    expect(within(screen.getByRole("main")).getByRole("link", { name: "Site look" }).getAttribute("href")).toBe("/admin/look");
  });

  it("opens a tile's editor straight after it, and the tile closes it again", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Edit Mariana" }));
    const editor = editorOf("Edit Mariana");
    const cards = [...document.querySelectorAll("[data-card]")];
    const at = cards.findIndex((c) => c.getAttribute("data-card") === mariana.key);
    expect(cards[at].compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(editor.compareDocumentPosition(cards[at + 1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(editor.parentElement!.className).toContain("col-span-full");
    expect(within(editor).getAllByRole("tab").map((t) => t.textContent!.replace(/[A-Z].*$/, (m) => m.split(/(?=[A-Z])/)[0]))).toEqual([
      "Look",
      "Fonts",
      "Fine-tune",
      "Icons",
      "Gallery",
    ]);
    const tile = screen.getByRole("button", { name: "Close Mariana" });
    expect(tile.getAttribute("aria-expanded")).toBe("true");
    await user.click(tile);
    expect(screen.queryByRole("region", { name: "Edit Mariana" })).toBeNull();
  });

  it("saves an edit by itself, the tile following it as it is made", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Edit Mariana" }));
    const editor = editorOf("Edit Mariana");
    await user.type(within(editor).getByLabelText("Name"), " Deep");
    // The tile reads the new name before anything is stored.
    screen.getByRole("button", { name: "Close Mariana Deep" });
    expect(lists()).toHaveLength(0);
    await waitFor(() => expect(lists()).toHaveLength(1), { timeout: 2000 });
    // The whole gallery goes out, this theme now a pack of its own.
    expect(lists()[0]).toHaveLength(shipped.length);
    expect(lists()[0].find((e) => e.key === mariana.key)).toMatchObject({ name: "Mariana Deep", builtin: mariana.builtin });
    await within(editor).findByText("Saved");
    // Edited, a built-in can be reset.
    within(editor).getByRole("button", { name: "Reset to original" });
  });

  it("edits the look the header switch names", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Edit Mariana" }));
    const editor = editorOf("Edit Mariana");
    within(editor).getByText("Colors of the dark look");
    await user.click(within(editor).getByRole("button", { name: "light" }));
    within(editor).getByText("Colors of the light look");
    await user.selectOptions(within(editor).getByLabelText("Design"), "flat");
    await waitFor(() => expect(lists()).toHaveLength(1), { timeout: 2000 });
    // Light diverges; dark keeps its design.
    expect(lists()[0].find((e) => e.key === mariana.key)).toMatchObject({ designLight: "flat", design: mariana.pack.design });
  });
});

describe("Themes: how a theme draws icons (#832)", () => {
  it("is the site's own until it's given its own, which can be as the app draws them", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Edit Outrun" }));
    const editor = within(editorOf("Edit Outrun"));
    const saved = () => lists().at(-1)?.find((e) => e.key === "Outrun")?.icons;
    await user.click(editor.getByRole("tab", { name: /^Icons\s*The site's own/ }));
    expect(editor.queryByRole("group", { name: "Icon color" })).toBeNull();
    const whose = within(editor.getByRole("group", { name: "This theme's icons" }));
    await user.click(whose.getByRole("button", { name: "Its own" }));
    editor.getByRole("tab", { name: /^Icons\s*Standard icons/ });
    await waitFor(() => expect(saved()).toEqual({}), { timeout: 4000 });
    // The samples show both looks.
    editor.getByRole("img", { name: "Four icons as the dark look draws them" });
    editor.getByRole("img", { name: "Four icons as the light look draws them" });
    await user.click(within(editor.getByRole("group", { name: "Icon color" })).getByRole("button", { name: "Mono" }));
    await user.click(within(editor.getByRole("group", { name: "Shape behind icons" })).getByRole("button", { name: "Circle" }));
    await waitFor(() => expect(saved()).toEqual({ color: "mono", shape: "circle" }), { timeout: 4000 });
    await user.click(whose.getByRole("button", { name: "The site's own" }));
    await waitFor(() => expect(saved()).toBeUndefined(), { timeout: 4000 });
    // Its own come back as they were.
    await user.click(whose.getByRole("button", { name: "Its own" }));
    await waitFor(() => expect(saved()).toEqual({ color: "mono", shape: "circle" }), { timeout: 4000 });
  });

  it("starts its own as the site's are, so choosing it changes nothing by itself", async () => {
    siteIcons = { color: "accent", size: "small" };
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Edit Outrun" }));
    const editor = within(editorOf("Edit Outrun"));
    await user.click(editor.getByRole("tab", { name: /^Icons/ }));
    await user.click(within(editor.getByRole("group", { name: "This theme's icons" })).getByRole("button", { name: "Its own" }));
    editor.getByRole("tab", { name: /^Icons\s*Accent icons · Small icons/ });
    await waitFor(() => expect(lists().at(-1)?.find((e) => e.key === "Outrun")?.icons).toEqual({ color: "accent", size: "small" }), { timeout: 4000 });
  });
});

// #1268, and #824's try-out: on a phone the default theme's tag stood where
// its name should, and at large text its menu hung out of the card.
describe("Themes: a tile's row", () => {
  // #937: with a theme of its own, light mode's was tagged nowhere.
  it("tags light mode's own theme beside the site's default, and says it in the line above and in its editor", async () => {
    const user = userEvent.setup();
    const hearth = shipped.find((r) => r.pack.name === "Hearth")!;
    mount([], mariana.key, { presetLight: hearth.key });
    expect(tileOf("Hearth").querySelector("[data-tags]")?.textContent).toBe("Light mode look");
    expect(tileOf("Mariana").querySelector("[data-tags]")?.textContent).toBe("Site default");
    expect(document.querySelectorAll("[data-tags]")).toHaveLength(2);
    screen.getByText(/^Site default: Mariana \(Hearth in light mode\), follows the device/);
    await user.click(screen.getByRole("button", { name: "Edit Hearth" }));
    within(editorOf("Edit Hearth")).getByRole("tab", { name: /^Gallery\s*Light mode look · Shown to visitors/ });
  });

  it("gives the name a line to itself where the cards are narrow, the tags and the menu under it", () => {
    mount();
    const name = screen.getByRole("button", { name: "Edit Mariana" });
    expect(name.className).toMatch(/@max-\[27rem\]:order-first/);
    expect(name.className).toMatch(/@max-\[27rem\]:basis-full/);
    const row = name.parentElement!;
    expect(row.className).toMatch(/\bflex-wrap\b/);
    // The menu keeps to the right of the line it shares with the handle and the tags.
    expect(screen.getByRole("button", { name: "More for Mariana" }).closest("span.relative")!.className).toMatch(/@max-\[27rem\]:ml-auto/);
    // The tags go under them, on a line of their own.
    const tags = document.querySelector<HTMLElement>("[data-tags]")!;
    expect(tags.textContent).toBe("Site default");
    expect(tags.className).toMatch(/(^| )order-last/);
    expect(tags.className).toMatch(/(^| )basis-full/);
    // And the list is the container those are keyed to.
    expect(row.closest("section")!.className).toMatch(/@container/);
  });
});

describe("Themes: the site default (#587)", () => {
  it("locks the switch on the current default, and moves it by switching another on", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Edit Mariana" }));
    await user.click(within(editorOf("Edit Mariana")).getByRole("tab", { name: /^Gallery/ }));
    const locked = screen.getByRole<HTMLInputElement>("switch", { name: "Site default" });
    expect(locked.checked).toBe(true);
    expect(locked.disabled).toBe(true);
    screen.getByText(/To change it, make another theme the default\./);

    await user.click(screen.getByRole("button", { name: "Edit Outrun" }));
    const outrun = shipped.find((r) => r.pack.name === "Outrun")!;
    await user.click(within(editorOf("Edit Outrun")).getByRole("tab", { name: /^Gallery/ }));
    const other = screen.getByRole<HTMLInputElement>("switch", { name: "Site default" });
    expect(other.checked).toBe(false);
    await user.click(other);
    expect(screen.getByRole<HTMLInputElement>("switch", { name: "Site default" }).disabled).toBe(true);
    within(tileOf("Mariana")).queryByText("Site default");
    expect(within(tileOf("Mariana")).queryByText("Site default")).toBeNull();
    await waitFor(() => expect(settingsSaves().at(-1)?.theme).toMatchObject({ preset: outrun.key, design: outrun.pack.design }), {
      timeout: 2000,
    });
  });

  it("has the site's default look follow an edit to the theme it came from", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Edit Mariana" }));
    await user.selectOptions(within(editorOf("Edit Mariana")).getByLabelText("Design"), "flat");
    await waitFor(() => expect(siteLook()).toMatchObject({ design: "flat" }), { timeout: 3000 });
    // Stored with the theme, so there's nothing for this page to send after it.
    await new Promise((r) => setTimeout(r, 800));
    expect(settingsSaves()).toHaveLength(0);
  });

  it("leaves the site alone when another theme is edited", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Edit Outrun" }));
    await user.selectOptions(within(editorOf("Edit Outrun")).getByLabelText("Design"), "flat");
    await waitFor(() => expect(lists()).toHaveLength(1), { timeout: 2000 });
    await new Promise((r) => setTimeout(r, 800));
    expect(settingsSaves()).toHaveLength(0);
  });
});

// #1289's second try-out: with the default theme deleted, nothing was left
// to say its font wasn't the site's own, and the next default was worn in it.
describe("Themes: deleting the site's default theme (#1289)", () => {
  // A theme of the admin's own: only those can be deleted.
  const harbour: ThemeEntryConfig = { ...mariana.pack, builtin: undefined, key: "t-harbour", name: "Harbour", font: "lora", typography: { textSize: "large" } };

  it("says what the site keeps of it, and records which fonts and type settings are the site's own", async () => {
    const user = userEvent.setup();
    mount([harbour], "t-harbour", { font: "lora", typography: { textSize: "large" } });
    await user.click(screen.getByRole("button", { name: "More for Harbour" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("It's the site's default theme. The site keeps the look it took from it, its fonts, text settings, density and icons too, until you choose another");
    expect(dialog.textContent).not.toContain("keeps its colors");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await screen.findByText("Deleted “Harbour”");
    // The site still wears the theme's, with its own (the shipped ones) noted beside them.
    expect(settingsSaves().at(-1)?.theme).toMatchObject({ font: "lora", typography: { textSize: "large" }, ownType: { font: "jakarta" } });
    // Noted before the theme went: after it, nothing could say which were which.
    const sent = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "PUT").map(([url]) => url);
    expect(sent).toEqual(["/api/settings", "/api/themes"]);
  });

  it("says only that visitors keep their copy for a theme the site doesn't name, and leaves the site alone", async () => {
    const user = userEvent.setup();
    mount([harbour]);
    await user.click(screen.getByRole("button", { name: "More for Harbour" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("Visitors who applied it keep their copy.");
    expect(dialog.textContent).not.toContain("the site's default theme");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await screen.findByText("Deleted “Harbour”");
    expect(settingsSaves()).toHaveLength(0);
  });
});

describe("Themes: adding and the rest (#587)", () => {
  it("opens a new theme's editor at the end, and adds it there", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "New theme" }));
    const editor = editorOf("New theme");
    const last = [...document.querySelectorAll("[data-card]")].at(-1)!;
    expect(last.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const name = within(editor).getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "Harbour");
    expect(lists()).toHaveLength(0);
    await user.click(within(editor).getByRole("button", { name: "Add theme" }));
    await screen.findByText("Theme added");
    expect(lists()[0].at(-1)).toMatchObject({ name: "Harbour" });
    expect(tiles().at(-1)).toBe("Harbour");
    expect(screen.queryByRole("region", { name: "New theme" })).toBeNull();
  });

  it("duplicates from a tile's menu, and hides a theme from there too", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "More for Mariana" }));
    await user.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    await screen.findByText("Added “Mariana copy”");
    const order = tiles();
    expect(order[order.indexOf("Mariana") + 1]).toBe("Mariana copy");

    await user.click(screen.getByRole("button", { name: "More for Outrun" }));
    await user.click(screen.getByRole("menuitem", { name: "Hide from visitors" }));
    await within(tileOf("Outrun")).findByText("Hidden");
    expect(lists().at(-1)!.find((e) => e.builtin === "Outrun")).toMatchObject({ hidden: true });
  });

  it("resets an edited built-in after asking, and the open editor shows it as shipped", async () => {
    const user = userEvent.setup();
    mount([{ key: mariana.key, builtin: mariana.builtin, ...mariana.pack, name: "Mariana Deep" }]);
    await user.click(screen.getByRole("button", { name: "Edit Mariana Deep" }));
    await user.click(within(editorOf("Edit Mariana Deep")).getByRole("button", { name: "Reset to original" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Reset" }));
    await screen.findByText("Reset “Mariana Deep”");
    const editor = editorOf("Edit Mariana");
    expect(within(editor).getByLabelText<HTMLInputElement>("Name").value).toBe("Mariana");
    expect(within(editor).queryByRole("button", { name: "Reset to original" })).toBeNull();
    expect(lists().at(-1)!.find((e) => e.key === mariana.key)).toEqual({ key: mariana.key, builtin: mariana.builtin });
  });
});
