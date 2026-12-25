import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { adminSession, request, useScratchConfig } from "@/lib/testing/routes";
import type { ThemeEntryConfig } from "@/lib/schema";
import { THEME_PACKS } from "@/lib/theme";
import { diffGallery } from "@/lib/theme-patch";

// The theme gallery, saved as what changed (#1346).
let route: typeof import("./route");
let config: typeof import("@/lib/config");
let session: string;

beforeAll(async () => {
  await useScratchConfig();
  vi.stubEnv("ADMIN_PASSWORD", "pw");
  route = await import("./route");
  config = await import("@/lib/config");
  session = await adminSession();
});

const put = (body: unknown, auth = true) => route.PUT(request("/api/themes", { method: "PUT", body, session: auth ? session : undefined }));
const stored = () => config.getThemeOverrides();
const find = async (key: string) => (await stored()).find((e) => e.key === key);
// A gallery with one theme's entry changed, as the page makes it.
const edited = (list: ThemeEntryConfig[], key: string, change: Partial<ThemeEntryConfig>) => list.map((e) => (e.key === key ? { ...e, ...change } : e));
const colors = { background: "#101010", foreground: "#fafafa", accentFrom: "#3366ff", accentTo: "#33ccff" };
const own = (key: string, name = key): ThemeEntryConfig & { key: string } => ({ key, name, design: "flat", scene: "none", dark: colors, light: colors });

beforeEach(async () => {
  await config.setThemeOverrides([own("harbour", "Harbour")]);
});

describe("PUT /api/themes", () => {
  it("is the admin's alone", async () => {
    expect((await put({ remove: ["harbour"] }, false)).status).toBe(401);
    expect(await find("harbour")).toBeDefined();
  });

  it("keeps what another tab changed, added and moved since this one loaded", async () => {
    // What both tabs loaded.
    const loaded = await stored();
    const bloom = { key: "Bloom", builtin: "Bloom", design: "sketch" as const };
    const rest = loaded.filter((e) => e.key !== "Bloom");
    expect((await put(diffGallery(loaded, [bloom, ...rest, own("cove", "Cove")]))).status).toBe(200);
    // The second tab edits Outrun, over the list as it had it.
    expect((await put(diffGallery(loaded, edited(loaded, "Outrun", { design: "flat" })))).status).toBe(200);
    expect(await find("Bloom")).toMatchObject({ design: "sketch" });
    expect(await find("Outrun")).toMatchObject({ design: "flat" });
    expect(await find("cove")).toMatchObject({ name: "Cove" });
    expect((await stored())[0].key).toBe("Bloom");
  });

  it("doesn't bring back a theme deleted elsewhere with another's edit", async () => {
    const loaded = await stored();
    await put({ remove: ["harbour"] });
    expect((await put(diffGallery(loaded, edited(loaded, "Outrun", { hidden: true })))).status).toBe(200);
    expect(await find("harbour")).toBeUndefined();
  });

  it("has the site's copy of its theme follow a patch, and not another theme's", async () => {
    const theme = (await config.getSettings()).theme;
    await config.updateSettings({ theme: { ...theme, preset: "Mariana", design: "glass" } } as never);
    await put({ upsert: [{ key: "Bloom", builtin: "Bloom", design: "sketch" }] });
    expect((await config.getSettings()).theme.design).toBe("glass");
    await put({ upsert: [{ key: "Mariana", builtin: "Mariana", design: "flat" }] });
    expect((await config.getSettings()).theme.design).toBe("flat");
  });

  it("refuses a theme with no key or no colors, and one past the limit, but lets a longer list be edited", async () => {
    expect((await put({ upsert: [{ builtin: "Bloom" }] })).status).toBe(400);
    expect((await put({ upsert: [{ key: "x", name: "X" }] })).status).toBe(400);
    const room = 100 - THEME_PACKS.length;
    await config.setThemeOverrides(Array.from({ length: room }, (_, i) => own(`t${i}`)));
    const res = await put({ upsert: [own("one-more")] });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("100 themes");
    expect(await find("one-more")).toBeUndefined();
    await config.setThemeOverrides(Array.from({ length: room + 2 }, (_, i) => own(`t${i}`)));
    expect((await put({ upsert: [{ ...own("t0"), hidden: true }] })).status).toBe(200);
    expect((await put({ remove: ["t1"] })).status).toBe(200);
  });

  // #1302: the admin's own pages refuse it (#1353), and this took it.
  it("refuses a theme with a built-in one's name, and still takes the other edits of one that has it", async () => {
    const res = await put({ upsert: [own("mine", "mariana ")] });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Another theme is called “mariana/);
    expect(await find("mine")).toBeUndefined();
    expect((await put({ upsert: [own("harbour", "Mariana")] })).status).toBe(400);
    expect((await put({ upsert: [{ key: "Bloom", builtin: "Bloom", name: "Mariana" }] })).status).toBe(400);
    expect((await put([own("mine", "Outrun")])).status).toBe(400);
    expect(await find("harbour")).toMatchObject({ name: "Harbour" });
    // A name a built-in one has given up is free, and two of your own are.
    expect((await put({ upsert: [{ key: "Mariana", builtin: "Mariana", name: "Trench" }, own("mine", "Mariana"), own("second", "Harbour")] })).status).toBe(200);
    // Stored so already, as from a config.yaml: the rest of it can be edited.
    await config.setThemeOverrides([]);
    const { mutate } = await import("@/lib/config/store");
    await mutate((c) => {
      c.themes = [own("twin", "Mariana")];
    });
    expect((await put({ upsert: [{ ...own("twin", "Mariana"), hidden: true }] })).status).toBe(200);
    expect(await find("twin")).toMatchObject({ hidden: true });
  });

  it("still takes a whole list", async () => {
    expect((await put([])).status).toBe(200);
    expect(await stored()).toEqual([]);
  });
});
