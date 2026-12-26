import { describe, it, expect } from "vitest";
import { formatCount } from "./format";

describe("formatCount", () => {
  it("keeps small counts whole and shortens big ones", () => {
    expect(formatCount(9_999)).toBe("9999");
    expect(formatCount(45_210)).toBe("45.2k");
    expect(formatCount(2_340_000)).toBe("2.3M");
  });

  // #490: 999,950 and up rounded to "1000.0k" before millions took over.
  it("switches to millions where thousands would show as 1000.0k", () => {
    expect(formatCount(999_949)).toBe("999.9k");
    expect(formatCount(999_950)).toBe("1.0M");
    expect(formatCount(999_999)).toBe("1.0M");
    expect(formatCount(1_000_000)).toBe("1.0M");
  });
});

// The dashboard tile shortened counts with its own copy, which still read
// 999,950 queries as "1000.0k" after #490; it uses this one now.
describe("the AdGuard tile's query count", () => {
  it("reads in millions from 999,950", async () => {
    const { tileContent } = await import("../glances");
    const entry = {
      id: "adguard",
      type: "adguard",
      label: "AdGuard Home",
      configured: true,
      enabled: true,
      urlSet: true,
      actionsAllowed: false,
      error: null,
      at: 0,
      data: {
        protectionEnabled: true,
        totalQueries: 999_950,
        blocked: 0,
        blockedRatio: 0,
        avgProcessingMs: null,
        windowLabel: null,
        series: [],
        blockedSeries: [],
        topBlocked: [],
        topQueried: [],
        topClients: [],
        safeBrowsing: 0,
        parental: 0,
        filters: null,
      },
    } as Parameters<typeof tileContent>[0];
    expect(tileContent(entry, 0, "admin").lines[0]).toBe("1.0M queries");
  });
});

// A service that turned down the key answered: its tile says so to the
// admin, not "offline" (#1099). A visitor's says only that it can't be
// reached.
describe("a tile whose key was refused", () => {
  const entry = (error: string) =>
    ({
      id: "radarr",
      type: "radarr",
      label: "Radarr",
      configured: true,
      enabled: true,
      urlSet: true,
      actionsAllowed: false,
      error,
      at: 0,
      data: null,
    }) as unknown as Parameters<typeof import("../glances").tileContent>[0];

  // A tile for everyone says neither, in words true of any failure (#1180).
  it("reads refused for the admin, and unavailable for everyone", async () => {
    const { tileContent } = await import("../glances");
    expect(tileContent(entry("Invalid API key"), 0, "admin")).toMatchObject({ state: "unreachable", caption: "refused" });
    expect(tileContent(entry("Invalid API key"), 0, "public")).toMatchObject({ caption: "", lines: ["Not available right now"] });
    expect(tileContent(entry("Couldn't connect"), 0, "admin").caption).toBe("out of reach");
  });

  // Mealie's try-out (#1116): "HTTP 500 · offline" of a Mealie that answered.
  it("reads not working for the admin when it answered with an error", async () => {
    const { tileContent } = await import("../glances");
    for (const [error, said] of [
      ["HTTP 500", "HTTP 500 — an error of its own, which its logs may explain"],
      ["Not a JSON response", "Something other than its data came back, such as a sign-in page: check the address"],
      ["Is the URL a Mealie?", "Is the URL a Mealie?"],
    ]) {
      expect(tileContent(entry(error), 0, "admin")).toMatchObject({ caption: "not working", lines: [said] });
      expect(tileContent(entry(error), 0, "public")).toMatchObject({ caption: "", lines: ["Not available right now"] });
    }
    // Slow, it may be up (#1138).
    expect(tileContent(entry("Timed out"), 0, "admin").caption).toBe("no answer");
    expect(tileContent(entry("Timed out"), 0, "public").caption).toBe("");
  });
});
