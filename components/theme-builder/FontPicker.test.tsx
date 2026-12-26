import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { PrefsProvider, type DefaultTheme } from "@/components/PrefsProvider";
import { FONTS, FONT_ROWS } from "@/lib/fonts";
import { FontPicker } from "./FontPicker";
import FontTab from "./FontTab";
import { OwnTextSizeNote } from "./TypeFields";
import { FontField } from "@/components/admin/FontField";
import { UploadedFontsProvider } from "@/components/UploadedFonts";
import { useThemeDraft, type ThemeDraft } from "./useThemeDraft";

// The font picker (#823): 36 fonts in their groups, searched, one Tab stop,
// each drawn in its own face without its file being fetched.

const tiles = (within_: HTMLElement = document.body) =>
  within(within_)
    .getAllByRole("button")
    .filter((b) => b.hasAttribute("aria-pressed"));
// What a tile is called: its text, less what's drawn for the eye alone (the
// name's picture, or the name in words until the pictures come).
const called = (tile: Element | null) => {
  const copy = tile?.cloneNode(true) as HTMLElement | undefined;
  copy?.querySelectorAll("[aria-hidden]").forEach((el) => el.remove());
  return copy?.textContent;
};
const names = () => tiles().map(called);

// jsdom lays nothing out, so nothing comes into sight but by hand.
const watched: (() => void)[] = [];
beforeEach(() => {
  watched.length = 0;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(private seen: (entries: { isIntersecting: boolean }[]) => void) {}
      observe() {
        watched.push(() => this.seen([{ isIntersecting: true }]));
      }
      disconnect() {}
    }
  );
});

describe("the font picker", () => {
  it("lists every font under its kind, the chosen one pressed", () => {
    render(<FontPicker label="Fonts for the text" value="lora" onPick={() => {}} />);
    const all = screen.getByRole("group", { name: "Fonts for the text" });
    expect(tiles(all)).toHaveLength(FONTS.length);
    for (const row of FONT_ROWS) {
      const group = within(all).getByRole("group", { name: row.name });
      expect(tiles(group).map(called)).toEqual(row.fonts.map((f) => f.name));
    }
    expect(tiles().filter((b) => b.getAttribute("aria-pressed") === "true").map(called)).toEqual(["Lora"]);
  });

  it("draws each name in its own face once the pictures have come, and keeps it the tile's name", async () => {
    render(<FontPicker label="Fonts" value={null} onPick={() => {}} />);
    const tile = screen.getByRole("button", { name: "Fraunces" });
    await waitFor(() => expect(tile.querySelectorAll("svg[aria-hidden] path").length).toBe(2));
    expect(screen.getByRole("button", { name: "Fraunces" })).toBe(tile);
    // A long name is on two lines, so it isn't drawn at half the size.
    expect(screen.getByRole("button", { name: "Atkinson Hyperlegible Next" }).querySelectorAll("svg").length).toBe(3);
    // No tile is set in its font: that would fetch all of them.
    expect(document.querySelector("[aria-pressed] [style*='--font-']")).toBeNull();
  });

  it("finds fonts by name, by kind and by the id config.yaml uses", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<FontPicker label="Fonts" value={null} onPick={onPick} />);
    const search = screen.getByRole("searchbox", { name: "Search the fonts" });
    await user.type(search, "Mono");
    expect(names()).toEqual(["Fira Code", "IBM Plex Mono", "JetBrains Mono", "Source Code Pro", "Space Mono"]);
    expect(screen.getByRole("status").textContent).toBe("5 fonts found.");
    // A kind with nothing found isn't shown at all.
    expect(screen.queryByRole("group", { name: "Serif" })).toBeNull();
    await user.clear(search);
    await user.type(search, "garam");
    expect(names()).toEqual(["EB Garamond"]);
    expect(screen.getByRole("status").textContent).toBe("1 font found.");
    // Down goes to it, and Enter from the search picks it.
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "EB Garamond" }));
    await user.click(search);
    expect(onPick).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    expect(onPick).toHaveBeenCalledExactlyOnceWith("garamond");
    await user.clear(search);
    await user.type(search, "grotesk");
    expect(names()).toEqual(["Space Grotesk"]);
    await user.clear(search);
    // As people write them: a space or a hyphen more or less.
    await user.type(search, "jet brains");
    expect(names()).toEqual(["JetBrains Mono"]);
    await user.clear(search);
    await user.type(search, "-");
    screen.getByText("No font matches “-”.");
    await user.clear(search);
    await user.type(search, "sans-serif");
    expect(names()).toEqual(FONT_ROWS[0].fonts.map((f) => f.name));
    await user.clear(search);
    await user.type(search, "serif");
    expect(names()).toEqual([...FONT_ROWS[1].fonts.map((f) => f.name), "DM Serif Display"]);
    await user.clear(search);
    await user.type(search, " zzz ");
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.getByRole("status").textContent).toBe("No font matches “zzz”.");
    await user.clear(search);
    expect(tiles()).toHaveLength(FONTS.length);
  });

  // #795: a grid of tiles is one Tab stop, and the arrows move within it.
  it("is one Tab stop, on the chosen font, with the arrows crossing from one kind to the next", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<FontPicker label="Fonts" value="worksans" onPick={onPick} />);
    expect(tiles().filter((b) => b.tabIndex === 0).map(called)).toEqual(["Work Sans"]);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("searchbox"));
    await user.tab();
    expect(called(document.activeElement)).toBe("Work Sans");
    // The last of the sans; the next is the first of the serifs.
    await user.keyboard("{ArrowRight}");
    expect(called(document.activeElement)).toBe("Crimson Pro");
    expect(onPick).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    expect(onPick).toHaveBeenCalledWith("crimson");
    await user.keyboard("{End}");
    expect(called(document.activeElement)).toBe("Righteous");
    await user.keyboard("{Home}");
    expect(called(document.activeElement)).toBe("Atkinson Hyperlegible Next");
    await user.tab();
    expect(tiles()).not.toContain(document.activeElement);
  });

  it("offers a choice that is no font ahead of them, and not in a search", async () => {
    const user = userEvent.setup();
    const none = vi.fn();
    render(<FontPicker label="Fonts" value={null} onPick={() => {}} lead={{ name: "Same as the text", hint: "Headings in Lora too", onPick: none }} />);
    const lead = tiles()[0];
    expect(lead.textContent).toBe("Same as the textHeadings in Lora too");
    expect(lead.getAttribute("aria-pressed")).toBe("true");
    await user.click(lead);
    expect(none).toHaveBeenCalled();
    await user.type(screen.getByRole("searchbox"), "lo");
    expect(names()).toEqual(["Lora"]);
  });

  // The fonts an admin uploaded (#825).
  it("has the uploaded fonts first, in their own faces, found by name or by the word", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    const mine = [{ id: "upload0a1b2c3d", name: "Grand Hotel" }, { id: "uploadffffffff", name: "Lobby" }] as const;
    render(
      <UploadedFontsProvider fonts={mine}>
        <FontPicker label="Fonts" value="uploadffffffff" onPick={onPick} />
      </UploadedFontsProvider>
    );
    expect(names().slice(0, 3)).toEqual(["Grand Hotel", "Lobby", FONT_ROWS[0].fonts[0].name]);
    expect(tiles()).toHaveLength(FONTS.length + 2);
    const group = screen.getByRole("group", { name: "Uploaded" });
    expect(tiles(group).map((t) => t.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    // Each in its own face once it's in sight, and its file fetched with it.
    const drawn = (id: string) => group.querySelector(`[style*='--font-${id}']`) !== null;
    expect([drawn("upload0a1b2c3d"), drawn("uploadffffffff")]).toEqual([false, false]);
    act(() => watched[0]());
    expect([drawn("upload0a1b2c3d"), drawn("uploadffffffff")]).toEqual([true, false]);
    await user.click(within(group).getByRole("button", { name: "Grand Hotel" }));
    expect(onPick).toHaveBeenCalledWith("upload0a1b2c3d");
    const search = screen.getByRole("searchbox", { name: "Search the fonts" });
    await user.type(search, "lob");
    expect(names()).toEqual(["Lobby"]);
    await user.clear(search);
    await user.type(search, "uploaded");
    expect(names()).toEqual(["Grand Hotel", "Lobby"]);
  });

  // #1340: its name was drawn in the standard font, as if that were the face.
  it("says which uploaded font has lost its file, in the list and in a form's field", () => {
    const fonts = [{ id: "upload0a1b2c3d", name: "Grand Hotel", missing: true }, { id: "uploadffffffff", name: "Lobby" }] as const;
    render(
      <UploadedFontsProvider fonts={fonts}>
        <FontPicker label="Fonts" value="lora" onPick={() => {}} />
        <FontField label="Heading font" value="upload0a1b2c3d" onChange={() => {}} />
      </UploadedFontsProvider>
    );
    const group = screen.getByRole("group", { name: "Uploaded" });
    expect(within(group).getByRole("button", { name: /^Grand Hotel/ }).textContent).toContain("Its file can't be read");
    expect(within(group).getByRole("button", { name: "Lobby" }).textContent).not.toContain("can't be read");
    // And nothing asks for it: only the other is watched for.
    expect(watched).toHaveLength(1);
    expect(screen.getByText(/^This font's file is missing or damaged, so it can't be shown\. Choose another\.$/)).toBeTruthy();
  });

  // jsdom lays nothing out, so the chosen tile is said to be 900px down.
  it("opens a form's list at the uploaded fonts, unless one of them is chosen, and at the chosen one without any", () => {
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return { top: this.getAttribute("aria-pressed") === "true" ? 900 : 0 } as DOMRect;
    });
    const opened = (value: "lora" | "upload0a1b2c3d", fonts: { id: "upload0a1b2c3d"; name: string }[]) => {
      const { container, unmount } = render(
        <UploadedFontsProvider fonts={fonts}>
          <FontPicker label="Fonts" value={value} onPick={() => {}} boxed />
        </UploadedFontsProvider>
      );
      const at = container.querySelector(".overflow-y-auto")!.scrollTop;
      unmount();
      return at;
    };
    const mine = [{ id: "upload0a1b2c3d", name: "Grand Hotel" }] as { id: "upload0a1b2c3d"; name: string }[];
    expect(opened("lora", [])).toBe(900);
    expect(opened("lora", mine)).toBe(0);
    expect(opened("upload0a1b2c3d", mine)).toBe(900);
    rect.mockRestore();
  });

  it("isn't offered a kind of its own where none is uploaded", () => {
    render(<FontPicker label="Fonts" value={null} onPick={() => {}} />);
    expect(screen.queryByRole("group", { name: "Uploaded" })).toBeNull();
  });

  it("says in a form's field when the font chosen has been deleted", () => {
    const { rerender } = render(<FontField label="Heading font" value="upload0a1b2c3d" onChange={() => {}} />);
    expect(screen.getByRole("button", { name: /Heading font/ }).textContent).toBe("A font that isn't here");
    expect(screen.getByText(/This font was uploaded and isn't here now/)).toBeTruthy();
    rerender(
      <UploadedFontsProvider fonts={[{ id: "upload0a1b2c3d", name: "Grand Hotel" }]}>
        <FontField label="Heading font" value="upload0a1b2c3d" onChange={() => {}} />
      </UploadedFontsProvider>
    );
    expect(screen.getByRole("button", { name: /Heading font/ }).textContent).toBe("Grand Hotel");
    expect(screen.queryByText(/isn't here now/)).toBeNull();
  });
});

const DEFAULT_THEME: DefaultTheme = { mode: "dark", design: "glass", scene: "aurora", font: "jakarta", accentFrom: "#a5f3fc", accentTo: "#4ade80" };

function Tab({ children }: { children: (d: ThemeDraft) => ReactNode }) {
  return children(useThemeDraft());
}
const mount = ({ uploaded = [], canUpload }: { uploaded?: { id: `upload${string}`; name: string; missing?: true }[]; canUpload?: boolean } = {}) =>
  render(
    <PrefsProvider defaults={{ timezone: "UTC", latitude: 0, longitude: 0, units: "metric" }} weatherEnabled={false} defaultTheme={DEFAULT_THEME}>
      <UploadedFontsProvider fonts={uploaded}>
        <Tab>{(d) => <FontTab d={d} canUpload={canUpload} />}</Tab>
      </UploadedFontsProvider>
    </PrefsProvider>
  );
const part = (name: RegExp) => within(screen.getByRole("group", { name: "Which font to set" })).getByRole("button", { name });
const html = () => [...document.documentElement.classList].filter((c) => /^(font|heading)-/.test(c)).sort();

describe("the Font tab", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute("style");
    document.documentElement.className = "";
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;
  });

  it("sets the text's font and the headings' with the one picker", async () => {
    const user = userEvent.setup();
    mount();
    expect(part(/^Text/).getAttribute("aria-pressed")).toBe("true");
    expect(part(/^Text/).textContent).toBe("TextPlus Jakarta Sans");
    expect(part(/^Headings/).textContent).toBe("HeadingsPlus Jakarta SansSame as the text");
    await user.click(screen.getByRole("button", { name: "Source Serif 4" }));
    expect(html()).toEqual(["font-sourceserif"]);
    expect(part(/^Text/).textContent).toBe("TextSource Serif 4");
    // The headings follow the text until they have a font of their own.
    expect(part(/^Headings/).textContent).toBe("HeadingsSource Serif 4Same as the text");

    await user.click(part(/^Headings/));
    const fonts = screen.getByRole("group", { name: "Fonts for the headings" });
    expect(within(fonts).getByRole("button", { name: /^Same as the text/ }).getAttribute("aria-pressed")).toBe("true");
    await user.click(within(fonts).getByRole("button", { name: "Oswald" }));
    expect(html()).toEqual(["font-sourceserif", "heading-oswald"]);
    expect(part(/^Headings/).textContent).toBe("HeadingsOswald");
    await user.click(within(fonts).getByRole("button", { name: /^Same as the text/ }));
    expect(html()).toEqual(["font-sourceserif"]);
  });

  // The page wears the last one picked and no other: their classes aren't in
  // the list of the bundled ones, which was all that came off (#825).
  it("puts on an uploaded font, another in its place, and takes it off", async () => {
    const user = userEvent.setup();
    mount({ uploaded: [{ id: "upload0a1b2c3d", name: "Grand Hotel" }, { id: "uploadffffffff", name: "Lobby" }] });
    const pick = (name: string) => user.click(screen.getByRole("button", { name }));
    await pick("Grand Hotel");
    expect(html()).toEqual(["font-upload0a1b2c3d"]);
    await pick("Lobby");
    expect(html()).toEqual(["font-uploadffffffff"]);
    expect(part(/^Text/).textContent).toBe("TextLobby");
    await user.click(part(/^Headings/));
    await pick("Grand Hotel");
    expect(html()).toEqual(["font-uploadffffffff", "heading-upload0a1b2c3d"]);
    await pick("Lobby");
    expect(html()).toEqual(["font-uploadffffffff", "heading-uploadffffffff"]);
    await user.click(screen.getByRole("button", { name: /^Same as the text/ }));
    await user.click(part(/^Text/));
    await pick("Lora");
    expect(html()).toEqual(["font-lora"]);
  });

  // #1270: the page is left in the device's own font.
  it("says when a font in use couldn't be downloaded, until another is chosen", async () => {
    const user = userEvent.setup();
    const root = document.documentElement.style;
    root.setProperty("--face-jakarta", '"Jakarta", "Jakarta Fallback"');
    root.setProperty("--face-lora", '"Lora", "Lora Fallback"');
    const load = vi.fn(async (font: string) => {
      if (font.includes("Lora")) throw new DOMException("A network error occurred.", "NetworkError");
      return [];
    });
    Object.defineProperty(document, "fonts", { value: { load }, configurable: true });
    mount();
    await user.click(screen.getByRole("button", { name: "Lora" }));
    await waitFor(() => expect(part(/^Text/).textContent).toBe("TextLoraLora couldn't be downloaded, so your device's own font shows. Load the page again to try once more."));
    // Said once, not of the headings in the text's font too.
    expect(part(/^Headings/).textContent).toBe("HeadingsLoraSame as the text");
    // And where it was pressed, which can be screens below (#1353), and heard.
    const words = part(/^Text/).textContent!.replace("TextLora", "");
    expect(within(screen.getByRole("group", { name: "Serif" })).getByText(words)).toBeTruthy();
    expect(screen.getAllByRole("status").map((el) => el.textContent)).toContain(words);
    // Only the font itself: what stands in for it may not be there either.
    expect(load.mock.calls.every(([font]) => /^1rem "(Jakarta|Lora)"$/.test(font))).toBe(true);
    await user.click(screen.getByRole("button", { name: "Plus Jakarta Sans" }));
    expect(part(/^Text/).textContent).toBe("TextPlus Jakarta Sans");
    // For the headings, beside theirs.
    await user.click(part(/^Headings/));
    await user.click(screen.getByRole("button", { name: "Lora" }));
    await within(screen.getByRole("group", { name: "Serif" })).findByText(words);
    expect(screen.getAllByRole("status").map((el) => el.textContent)).toContain(words);
    Reflect.deleteProperty(document, "fonts");
  });

  // Its file can't come by loading the page again, which that note advises.
  it("says once that an uploaded font in use has lost its file", async () => {
    const user = userEvent.setup();
    document.documentElement.style.setProperty("--font-upload0a1b2c3d", '"upload0a1b2c3d", "Jakarta"');
    const load = vi.fn(async () => Promise.reject(new DOMException("A network error occurred.", "NetworkError")));
    Object.defineProperty(document, "fonts", { value: { load }, configurable: true });
    mount({ uploaded: [{ id: "upload0a1b2c3d", name: "Grand Hotel", missing: true }] });
    await user.click(screen.getByRole("button", { name: /^Grand Hotel/ }));
    await act(async () => {});
    const words = "This font's file is missing or damaged, so it can't be shown. Choose another.";
    expect(part(/^Text/).textContent).toBe(`TextGrand Hotel${words}`);
    expect(within(screen.getByRole("group", { name: "Uploaded" })).getByText(words)).toBeTruthy();
    expect(screen.queryByText(/Load the page again/)).toBeNull();
    Reflect.deleteProperty(document, "fonts");
  });

  it("points only someone who may add a font to where that's done", () => {
    const { unmount } = mount();
    expect(screen.queryByRole("link", { name: "Site look" })).toBeNull();
    unmount();
    mount({ canUpload: true });
    expect(screen.getByRole("link", { name: "Site look" }).getAttribute("href")).toBe("/admin/look#settings-card-uploaded-fonts");
  });

  it("says when the text is in a face made for headings, and moves it there", async () => {
    const user = userEvent.setup();
    mount();
    expect(screen.queryByText(/is made for headings/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Bebas Neue" }));
    // Not refused: it's the text's font now.
    expect(html()).toEqual(["font-bebas"]);
    // Said under its kind's tiles, where it was pressed.
    const said = screen.getByText("Bebas Neue is made for headings: it has capitals only. Used for the headings instead, it leaves the text in Plus Jakarta Sans.");
    expect(screen.getByRole("group", { name: "Display" }).contains(said)).toBe(true);
    await user.click(screen.getByRole("button", { name: "Use it for the headings instead" }));
    expect(html()).toEqual(["heading-bebas"]);
    // The button pressed is gone: the keyboard goes on from the headings.
    expect(document.activeElement).toBe(part(/^Headings/));
    expect(part(/^Text/).textContent).toBe("TextPlus Jakarta Sans");
    expect(part(/^Headings/).textContent).toBe("HeadingsBebas Neue");
    expect(part(/^Headings/).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText(/is made for headings/)).toBeNull();
  });

  // #1371: Light and Bold did nothing there, with nothing said.
  it("says beside the headings' weight when their font has only one", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(part(/^Headings/));
    const by = () => screen.getByRole("group", { name: "Heading weight" }).closest("section")!;
    expect(by().textContent).not.toContain("look the same");
    await user.click(screen.getByRole("button", { name: "Bebas Neue" }));
    within(by()).getByText("Bebas Neue has capitals only and one weight, so titles in it look the same in each Weight.");
    await user.click(screen.getByRole("button", { name: "Righteous" }));
    within(by()).getByText("Righteous has one weight, so titles in it look the same in each Weight.");
    await user.click(screen.getByRole("button", { name: "Oswald" }));
    expect(by().textContent).not.toContain("look the same");
  });

  // It gave the text the site's font, whatever it had been in.
  it("puts the text back in the font it had", async () => {
    const user = userEvent.setup();
    mount();
    for (const name of ["Lora", "Bebas Neue", "Righteous"]) await user.click(screen.getByRole("button", { name }));
    screen.getByText(/it leaves the text in Lora\.$/);
    await user.click(screen.getByRole("button", { name: "Use it for the headings instead" }));
    expect(html()).toEqual(["font-lora", "heading-righteous"]);
  });

  it("starts a search afresh for the headings", async () => {
    const user = userEvent.setup();
    mount();
    await user.type(screen.getByRole("searchbox"), "mono");
    await user.click(part(/^Headings/));
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("");
    screen.getByRole("button", { name: /^Same as the text/ });
  });

  // In the admin, Enter in a field of a new item adds the item: a search
  // for a font added a theme with none, and showed it to visitors.
  it("keeps Enter in the search to itself", () => {
    mount();
    expect(fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" })).toBe(false);
  });

  // #824: a font for the numbers, one more of the row and not one more grid.
  it("sets a font for the numbers with the same picker, and says when its figures won't line up", async () => {
    const user = userEvent.setup();
    mount();
    const root = document.documentElement;
    expect(part(/^Numbers/).textContent).toBe("NumbersPlus Jakarta SansSame as the text");
    await user.click(part(/^Numbers/));
    const fonts = screen.getByRole("group", { name: "Fonts for the numbers" });
    expect(within(fonts).getByRole("button", { name: /^Same as the text/ }).getAttribute("aria-pressed")).toBe("true");
    await user.click(within(fonts).getByRole("button", { name: "JetBrains Mono" }));
    expect(root.getAttribute("data-numbers")).toBe("jetbrains");
    expect(root.style.getPropertyValue("--font-numbers")).toBe("var(--font-jetbrains)");
    // The text and the headings keep theirs.
    expect(html()).toEqual([]);
    expect(called(part(/^Numbers/))).toBe("NumbersJetBrains Mono");
    expect(screen.queryByText(/aren't all one width/)).toBeNull();
    await user.click(within(fonts).getByRole("button", { name: "Poppins" }));
    screen.getByText("Poppins's figures aren't all one width, so a clock shifts sideways as it ticks.");
    await user.click(within(fonts).getByRole("button", { name: /^Same as the text/ }));
    expect(root.hasAttribute("data-numbers")).toBe(false);
    expect(root.style.getPropertyValue("--font-numbers")).toBe("");
    // Standard, as the site's are: no choice of them is left stored.
    expect(window.localStorage.getItem("ctrlcenter:typography")).toBeNull();
  });

  it("sets the text's size with the text's font", async () => {
    const user = userEvent.setup();
    mount();
    const size = screen.getByRole("group", { name: "Text size" });
    expect(within(size).getAllByRole("button").map((b) => `${b.textContent}${b.getAttribute("aria-pressed") === "true" ? "*" : ""}`)).toEqual(["Small", "Standard*", "Large"]);
    await user.click(within(size).getByRole("button", { name: "Large" }));
    expect(document.documentElement.style.getPropertyValue("--text-size")).toBe("1.15");
    expect(JSON.parse(window.localStorage.getItem("ctrlcenter:typography")!)).toEqual({ dark: { textSize: "large" }, light: null });
    await user.click(within(size).getByRole("button", { name: "Small" }));
    expect(document.documentElement.style.getPropertyValue("--text-size")).toBe("0.9");
    // It's the text's: the headings' and the numbers' panels don't have it.
    await user.click(part(/^Headings/));
    expect(screen.queryByRole("group", { name: "Text size" })).toBeNull();
  });

  // The try-out: text size in My account is the reader's own, so the
  // theme's, set here, changes nothing on the page they're looking at.
  it("says so where the reader's own text size is used in the theme's place, and still sets the theme's", async () => {
    const user = userEvent.setup();
    const { unmount } = mount();
    expect(screen.queryByText(/^Your own text size/)).toBeNull();
    unmount();
    window.localStorage.setItem("ctrlcenter:text-size", "large");
    mount();
    // Theirs is a row further up this page, and a phone shows no preview
    // to point at (the second try-out): the note sends them nowhere.
    screen.getByText("Your own text size (Large), set above, is used in its place on the pages you see.");
    const size = screen.getByRole("group", { name: "Text size" });
    await user.click(within(size).getByRole("button", { name: "Small" }));
    expect(JSON.parse(window.localStorage.getItem("ctrlcenter:typography")!)).toEqual({ dark: { textSize: "small" }, light: null });
    expect(within(size).getByRole("button", { name: "Small" }).getAttribute("aria-pressed")).toBe("true");
    expect(document.documentElement.style.getPropertyValue("--text-size")).toBe("1.15");
    expect(window.localStorage.getItem("ctrlcenter:text-size")).toBe("large");
    // In the admin, where a preview shows the theme's and theirs is set elsewhere, it says both.
    render(
      <PrefsProvider defaults={{ timezone: "UTC", latitude: 0, longitude: 0, units: "metric" }} weatherEnabled={false} defaultTheme={DEFAULT_THEME}>
        <OwnTextSizeNote />
      </PrefsProvider>
    );
    screen.getByText("Your own text size (Large) is used in its place on the pages you see, and the preview shows the theme’s. Yours is set in My account, under Look.");
  });

  it("sets the headings' weight, letter spacing and case with their font, keeping the rest", async () => {
    const user = userEvent.setup();
    mount();
    const root = document.documentElement;
    await user.click(within(screen.getByRole("group", { name: "Text size" })).getByRole("button", { name: "Large" }));
    expect(screen.queryByRole("group", { name: "Heading weight" })).toBeNull();
    await user.click(part(/^Headings/));
    const press = (group: string, name: string) => user.click(within(screen.getByRole("group", { name: group })).getByRole("button", { name }));
    await press("Heading weight", "Bold");
    await press("Heading letter spacing", "Wide");
    await press("Case of section labels", "Small caps");
    expect(root.style.getPropertyValue("--heading-weight")).toBe("700");
    expect(root.style.getPropertyValue("--heading-spacing")).toBe("0.05em");
    expect(root.getAttribute("data-heading-spacing")).toBe("wide");
    expect(root.style.getPropertyValue("--label-transform")).toBe("none");
    expect(root.style.getPropertyValue("--label-caps")).toBe("small-caps");
    expect(root.style.getPropertyValue("--text-size")).toBe("1.15");
    expect(JSON.parse(window.localStorage.getItem("ctrlcenter:typography")!).dark).toEqual({
      textSize: "large",
      headingWeight: "bold",
      headingSpacing: "wide",
      headingCase: "smallcaps",
    });
    await press("Case of section labels", "As written");
    expect(root.style.getPropertyValue("--label-transform")).toBe("none");
    expect(root.style.getPropertyValue("--label-caps")).toBe("");
    await press("Case of section labels", "Capitals");
    expect(root.style.getPropertyValue("--label-transform")).toBe("");
  });

  // The figures are the number font's once there is one.
  it("stops saying the text's figures won't line up once the numbers have a font", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "DM Sans" }));
    screen.getByText(/^DM Sans's figures aren't all one width/);
    await user.click(part(/^Numbers/));
    await user.click(within(screen.getByRole("group", { name: "Fonts for the numbers" })).getByRole("button", { name: "Inter" }));
    await user.click(part(/^Text/));
    expect(screen.queryByText(/aren't all one width/)).toBeNull();
  });

  it("says when the text's figures won't line up", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "DM Sans" }));
    screen.getByText("DM Sans's figures aren't all one width, so a clock shifts sideways as it ticks.");
    await user.click(screen.getByRole("button", { name: "Orbitron" }));
    screen.getByText(/^Orbitron is made for headings: small text in it is hard to read\. Its figures aren't all one width/);
    await user.click(screen.getByRole("button", { name: "Inter" }));
    expect(screen.queryByText(/aren't all one width/)).toBeNull();
  });
});
