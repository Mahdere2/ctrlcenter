import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import * as YAML from "js-yaml";
import { useScratchConfig } from "@/lib/testing/routes";
import type { PublicConfig } from "@/lib/api-auth";

// /media, as the route draws it (#840's review): on for everyone, with every
// integration chosen for it switched off, a visitor is told it isn't there,
// as the menu doesn't offer it; an admin is still told what it needs.
let configPath: string;
let MediaRoutePage: typeof import("./MediaPage").MediaRoutePage;

beforeAll(async () => {
  configPath = await useScratchConfig();
  ({ MediaRoutePage } = await import("./MediaPage"));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function write(plex: { enabled: boolean }) {
  await fs.writeFile(
    configPath,
    YAML.dump({
      settings: { media: { enabled: true, who: "everyone", integrations: ["plex"] } },
      integrations: [{ id: "plex", type: "plex", url: "http://plex.media.test:32400", apiKey: "k", ...plex }],
    }),
    "utf8"
  );
}
const visitor = { viewer: null, isAdmin: false } as unknown as PublicConfig;
const admin = { viewer: { isAdmin: true }, isAdmin: true } as unknown as PublicConfig;
const notFound = { digest: expect.stringMatching(/;404$/) };

describe("/media with nothing feeding it", () => {
  it("is not found for a visitor while the one chosen is switched off", async () => {
    await write({ enabled: false });
    await expect(MediaRoutePage({ pub: visitor, bar: null })).rejects.toMatchObject(notFound);
  });
  it("is the visitor's once it's switched on", async () => {
    // Plex isn't there to answer: the page is drawn saying so.
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("fetch failed"))));
    await write({ enabled: true });
    const page = await MediaRoutePage({ pub: visitor, bar: null });
    expect(page.props.rows.recent).toMatchObject({ fed: true, unread: true });
  });
  it("still answers an admin, saying the chosen one is switched off", async () => {
    await write({ enabled: false });
    const page = await MediaRoutePage({ pub: admin, bar: null });
    expect(page.props).toMatchObject({ isAdmin: true, chosen: true });
    expect(page.props.rows.recent.fed).toBe(false);
  });
});
