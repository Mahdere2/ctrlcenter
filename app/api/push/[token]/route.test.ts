import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import fs from "node:fs/promises";
import * as YAML from "js-yaml";
import { useScratchConfig, request, params } from "@/lib/testing/routes";
import { lastPushAt, pushFailed, resetPushState } from "@/lib/push";

// Push checks (#294): a public route gated only by the app's token.
let GET: typeof import("./route").GET;
let POST: typeof import("./route").POST;

const TOKEN = "Zm9vYmFyYmF6cXV4cXV1eA";
const SEALED = "enc:v1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

beforeAll(async () => {
  const configPath = await useScratchConfig();
  await fs.writeFile(
    configPath,
    YAML.dump({
      apps: [
        { id: "backup", name: "Backup", url: "https://backup.test", checkType: "push", pushToken: TOKEN },
        // A token on an app that isn't a push check doesn't count.
        { id: "web", name: "Web", url: "https://web.test", checkType: "http", pushToken: "old-token" },
        // One no key here opens (#889): its ciphertext is no address.
        { id: "lost", name: "Lost", url: "https://lost.test", checkType: "push", pushToken: SEALED },
      ],
    }),
    "utf8"
  );
  ({ GET, POST } = await import("./route"));
});

beforeEach(() => resetPushState(0));

let ip = 0;
const ping = (handler: typeof GET, token: string, query = "") =>
  handler(
    request(`/api/push/${token}${query}`, {
      method: handler === GET ? "GET" : "POST",
      headers: { "sec-fetch-site": "cross-site", "x-forwarded-for": `198.51.100.${++ip}` },
    }),
    params({ token })
  );

describe("/api/push/[token]", () => {
  it("records a ping for the matching app, by GET or POST", async () => {
    expect((await ping(GET, TOKEN)).status).toBe(200);
    expect(lastPushAt("backup")).toBeGreaterThan(0);
    resetPushState(0);
    expect((await ping(POST, TOKEN)).status).toBe(200);
    expect(lastPushAt("backup")).toBeGreaterThan(0);
  });

  // #775's try-out: Uptime Kuma's jobs say it so, and it read as up.
  it("takes a job's word that it failed, until its next call", async () => {
    expect((await ping(GET, TOKEN, "?status=down&msg=Disk%20full&ping=")).status).toBe(200);
    expect(pushFailed("backup")).toBe(true);
    await ping(GET, TOKEN, "?status=up&msg=OK&ping=");
    expect(pushFailed("backup")).toBe(false);
    await ping(POST, TOKEN, "?status=down");
    await ping(POST, TOKEN);
    expect(pushFailed("backup")).toBe(false);
  });

  it("gives one 404 for an unknown token, or one on a non-push app", async () => {
    expect((await ping(GET, "nope")).status).toBe(404);
    expect((await ping(GET, "old-token")).status).toBe(404);
    expect(lastPushAt("web")).toBe(0);
  });

  it("takes no ping at a token the key couldn't open, though its ciphertext is in the file (#889)", async () => {
    expect((await ping(GET, SEALED)).status).toBe(404);
    expect(lastPushAt("lost")).toBe(0);
  });
});
