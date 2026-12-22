import { beforeAll, describe, expect, it } from "vitest";
import { useScratchConfig } from "@/lib/testing/routes";
import { newInstance } from "@/lib/schema";

let config: typeof import("@/lib/config");
beforeAll(async () => {
  await useScratchConfig();
  config = await import("@/lib/config");
});

// #1220: named from the page's own config, a member's integrations were
// "Integration" and "Integration 2", since that copy lists none.
describe("namesOfShown", () => {
  it("names an integration's card for a member, whose config has no integrations", async () => {
    await config.replaceIntegrations([{ id: "plex", type: "plex", name: "Plex upstairs", enabled: true, url: "http://plex.lan" }] as never);
    await config.replaceWidgets([{ ...newInstance("integration", "tile"), integration: "plex" }, newInstance("calendar", "cal"), newInstance("headerCard", "head")]);
    const theirs = config.stripSecrets(await config.readConfigInternal());
    expect(theirs.integrations).toEqual([]);
    const { namesOfShown } = await import("./names");
    expect(await namesOfShown(theirs.widgets)).toEqual({ tile: "Plex upstairs", cal: "Upcoming", head: "Weather and clock" });
  });

  it("names no card but those it's given", async () => {
    const { namesOfShown } = await import("./names");
    expect(await namesOfShown([])).toEqual({});
  });
});
