import { describe, it, expect, beforeAll, vi } from "vitest";
import fs from "node:fs/promises";
import * as YAML from "js-yaml";
import { useScratchConfig, request, adminSession, memberSession } from "@/lib/testing/routes";
import type { StatusUptime } from "@/lib/status";

// What a board's status card lists (#1227): it never names a private app to
// someone who can't see it, as the Status page doesn't.
let GET: typeof import("./route").GET;

const app = (id: string, over = {}) => ({ id, name: id, url: `https://${id}.example.com`, ...over });

beforeAll(async () => {
  const configPath = await useScratchConfig();
  vi.stubEnv("ADMIN_PASSWORD", "pw");
  await fs.writeFile(
    configPath,
    YAML.dump({
      settings: { statusChecks: true },
      apps: [app("open"), app("shared", { private: true, audience: { users: ["sam"] } }), app("vault", { private: true }), app("unchecked", { monitor: false })],
    }),
    "utf8"
  );
  ({ GET } = await import("./route"));
});

const read = async (query = "", session?: string) => {
  const res = await GET(request(`/api/status/uptime${query}`, session ? { session } : {}));
  return { cache: res.headers.get("cache-control"), body: (await res.json()) as StatusUptime };
};
const ids = ({ body }: { body: StatusUptime }) => body.apps.map((a) => a.id);

describe("GET /api/status/uptime", () => {
  it("lists the checked apps the caller sees on the Status page", async () => {
    expect(ids(await read())).toEqual(["open"]);
    expect(ids(await read("", await memberSession("sam")))).toEqual(["open", "shared"]);
    expect(ids(await read("", await memberSession("kim")))).toEqual(["open"]);
    expect(ids(await read("", await adminSession()))).toEqual(["open", "shared", "vault"]);
    expect((await read()).cache).toBe("private, no-store");
  });

  it("takes a day, a week or a month, and anything else as a day", async () => {
    expect((await read("?range=d7")).body.range).toBe("d7");
    expect((await read("?range=d30")).body.range).toBe("d30");
    expect((await read("?range=d90")).body.range).toBe("d1");
    expect((await read("?range=constructor")).body.range).toBe("d1");
  });
});
