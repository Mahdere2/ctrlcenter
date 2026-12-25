import { afterEach, describe, it, expect, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

const tree = () => new Response(JSON.stringify({ svg: ["sonarr.svg", "plex.svg"] }), { status: 200 });

// The picker's list of every icon comes from the CDN in the browser. A
// refusal there (a 403 or a 5xx) is asked once more after a pause, as the
// icons themselves are (#1084, #1093).
describe("the picker's icon list", () => {
  it.each([403, 502])("is asked for once more after a refusal (%i)", async (status) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("refused", { status })).mockResolvedValueOnce(tree());
    vi.stubGlobal("fetch", fetchMock);
    const { fetchIconSlugs } = await import("./icons");
    const got = fetchIconSlugs();
    while (vi.getTimerCount() === 0) await new Promise((r) => setImmediate(r));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await got).toEqual(["plex", "sonarr"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("says it couldn't load after a 404, without asking again", async () => {
    const fetchMock = vi.fn(async () => new Response("no", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const { fetchIconSlugs } = await import("./icons");
    await expect(fetchIconSlugs()).rejects.toThrow("Failed to load icon list");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

// The index as a page gets it (lib/icon-cache.ts compactIconMetadata).
describe("which of an icon's files is drawn, and whether it shows (#1304, #1328)", () => {
  const index = {
    portainer: { colors: { light: "portainer-dark", dark: "portainer" }, faint: "dark" as const },
    "portainer-dark": { faint: "light" as const },
    radarr: { faint: "dark" as const },
  };

  it("is the pale one on a dark page and the dark one on a light page", async () => {
    const { resolveThemedIconUrl } = await import("./icons");
    expect(resolveThemedIconUrl("portainer", index, false)).toBe("/api/icons/cdn/portainer-dark");
    expect(resolveThemedIconUrl("portainer", index, true)).toBe("/api/icons/cdn/portainer");
    expect(resolveThemedIconUrl("Radarr", index, false)).toBe("/api/icons/cdn/radarr");
  });

  it("goes by the file drawn, not the icon's name", async () => {
    const { isFaintIcon } = await import("./icons");
    const on = (file: string, light: boolean) => isFaintIcon(`/api/icons/cdn/${file}`, index, light);
    expect([on("radarr", false), on("radarr", true)]).toEqual([true, false]);
    expect([on("portainer-dark", false), on("portainer", true)]).toEqual([false, false]);
    expect([on("portainer", false), on("portainer-dark", true)]).toEqual([true, true]);
    expect(on("plex", false)).toBe(false);
  });

  it("isn't known of an uploaded icon or one from an address", async () => {
    const { isFaintIcon } = await import("./icons");
    for (const url of ["/api/icons/radarr", "https://example.com/api/icons/cdn/radarr", "https://example.com/radarr"]) expect(isFaintIcon(url, index, false)).toBe(false);
  });
});
