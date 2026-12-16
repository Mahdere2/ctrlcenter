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
