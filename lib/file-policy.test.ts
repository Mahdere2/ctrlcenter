import fs from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { request, useScratchConfig } from "@/lib/testing/routes";
import { contentSecurityPolicy, filePolicy } from "./csp";

// A file served by itself has a stricter policy than a page (#1339). Its
// route set one, and the proxy's took its place on the way out.
const FILES = [
  "/api/icons/logo-0a1b2c3d.svg",
  "/api/icons/cdn/plex",
  "/api/fonts/upload0a1b2c3d",
  "/api/status/badge/plex.svg",
  "/api/media/poster/abc",
];
const directives = (policy: string) => new Map(policy.split("; ").map((d) => [d.split(" ")[0], d.split(" ").slice(1)]));

describe("a file's own Content-Security-Policy", () => {
  let proxy: typeof import("@/proxy").proxy;
  beforeAll(async () => {
    await useScratchConfig("settings:\n  title: Home\n");
    vi.stubEnv("ADMIN_PASSWORD", "pw");
    ({ proxy } = await import("@/proxy"));
  });

  it("is what the proxy sends for it, and the page's for anything else", async () => {
    const sent = async (at: string) => (await proxy(request(at))).headers.get("content-security-policy");
    for (const at of FILES) {
      expect(await sent(at), at).toBe(filePolicy(at));
      expect(await sent(at), at).toMatch(/^default-src 'none'; /);
    }
    for (const at of ["/", "/b/media", "/status/feed.xml", "/api/status", "/api/status/badge", "/api/icons", "/api/fonts", "/x/api/icons/a.svg", "/api/icons/a/b"]) {
      expect(await sent(at), at).toMatch(/^default-src 'self'; /);
    }
  });

  // default-src covers what a file fetches, and not where a form in an SVG
  // may go, or who may frame it.
  it("allows nothing the page's refuses", () => {
    const page = directives(contentSecurityPolicy("n", false));
    for (const at of FILES) {
      const file = directives(filePolicy(at)!);
      for (const [name, allowed] of page) {
        const own = file.get(name) ?? (["base-uri", "form-action", "frame-ancestors"].includes(name) ? null : file.get("default-src")!);
        expect(own, `${at} says nothing of ${name}`).not.toBeNull();
        expect(own!.filter((source) => source !== "'none'" && !allowed.includes(source)), `${at} ${name}`).toEqual([]);
      }
    }
  });

  // A route that sets one of its own is sent with the page's until it's
  // listed in lib/csp.ts.
  it("is listed for every route that sets one", async () => {
    const root = path.join(__dirname, "..", "app");
    const setting: string[] = [];
    for (const entry of await fs.readdir(root, { recursive: true })) {
      if (!/(^|\/)route\.tsx?$/.test(entry)) continue;
      if (/["']content-security-policy["']/i.test(await fs.readFile(path.join(root, entry), "utf8"))) setting.push(`/${path.dirname(entry)}`);
    }
    expect(setting.length).toBeGreaterThan(0);
    expect(setting.filter((at) => !filePolicy(at.replace(/\[[^\]]+\]/g, "x")))).toEqual([]);
  });
});
