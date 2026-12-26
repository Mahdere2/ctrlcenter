import fs from "node:fs/promises";
import path from "node:path";
import * as YAML from "js-yaml";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { adminSession, request, useScratchConfig } from "@/lib/testing/routes";

// A backup carries the fonts an admin uploaded (#825), through the real
// handlers.
let route: typeof import("./route");
let restoring: typeof import("./restore/route");
let configPath: string;
let session: string;
let woff2: Buffer;
const A = "upload0a1b2c3d";
const B = "uploadffffffff";
const fontFile = (id: string) => path.join(path.dirname(configPath), "uploads", `${id}.woff2`);
const row = (id: string, name: string) => ({ id, name, weight: 300, weightMax: 700 });

beforeAll(async () => {
  configPath = await useScratchConfig();
  route = await import("./route");
  restoring = await import("./restore/route");
  session = await adminSession();
  woff2 = await fs.readFile("node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2");
});
async function start(fonts: unknown[], onDisk: string[]) {
  await fs.rm(path.dirname(fontFile(A)), { recursive: true, force: true });
  await fs.mkdir(path.dirname(fontFile(A)), { recursive: true });
  for (const id of onDisk) await fs.writeFile(fontFile(id), woff2);
  await fs.writeFile(configPath, YAML.dump({ settings: { title: "Before", theme: { font: A } }, fonts }), "utf8");
}
beforeEach(async () => {
  vi.stubEnv("ADMIN_PASSWORD", "pw");
  await start([row(A, "Fredoka")], [A]);
});

const exported = async () => (await route.GET(request("/api/config", { session }))).json();
const restore = (body: unknown) => restoring.POST(request("/api/config/restore", { method: "POST", body, session }));
const fonts = async () => (YAML.load(await fs.readFile(configPath, "utf8")) as { fonts: { id: string }[] }).fonts;

describe("uploaded fonts in a backup", () => {
  it("go out by themselves, and come back on an instance without them", async () => {
    const backup = await exported();
    expect(backup.fonts).toEqual([row(A, "Fredoka")]);
    expect(backup.fontFiles).toEqual([{ id: A, data: woff2.toString("base64") }]);
    // Not among the icons, where an older CtrlCenter would refuse the file.
    expect(backup.uploads).toBeUndefined();

    await start([], []);
    const res = await restore(backup);
    expect(res.status).toBe(200);
    expect(await fs.readFile(fontFile(A))).toEqual(woff2);
    expect(await fonts()).toEqual([row(A, "Fredoka")]);
    expect((YAML.load(await fs.readFile(configPath, "utf8")) as { settings: { theme: { font: string } } }).settings.theme.font).toBe(A);
  });

  it("leaves the ones here beside the ones it brings", async () => {
    const backup = await exported();
    await start([row(B, "Here already"), row(A, "Older name")], [B]);
    expect((await restore(backup)).status).toBe(200);
    expect(await fonts()).toEqual([row(A, "Fredoka"), row(B, "Here already")]);
    expect(await fs.readFile(fontFile(B))).toEqual(woff2);
    // And a backup from before there were any.
    expect((await restore({ settings: { title: "Old" } })).status).toBe(200);
    expect((await fonts()).map((f) => f.id)).toEqual([A, B]);
  });

  it("numbers a font here that has the name of one it brings", async () => {
    const backup = await exported();
    await start([row(B, "fredoka")], [B]);
    expect((await restore(backup)).status).toBe(200);
    expect(await fonts()).toEqual([row(A, "Fredoka"), row(B, "fredoka 2")]);
  });

  // It would be refused with the lot, when it was needed.
  it("leaves out a file that's damaged, so the rest can be restored", async () => {
    await start([row(A, "Fredoka"), row(B, "Other")], [A, B]);
    await fs.writeFile(fontFile(A), woff2.subarray(0, 5000));
    const backup = await exported();
    expect(backup.fonts).toHaveLength(2);
    expect(backup.fontFiles.map((f: { id: string }) => f.id)).toEqual([B]);
    expect((await restore(backup)).status).toBe(200);
  });

  it("replaces nothing when there's no room for a font", async () => {
    const backup = await exported();
    await start([], []);
    const rename = fs.rename;
    const full = vi.spyOn(fs, "rename").mockImplementation(async (from, to) => {
      if (String(to).endsWith(".woff2")) throw Object.assign(new Error("ENOSPC: no space left on device"), { code: "ENOSPC" });
      return rename(from, to);
    });
    expect((await restore({ ...backup, settings: { title: "After" } })).status).toBe(507);
    full.mockRestore();
    expect((YAML.load(await fs.readFile(configPath, "utf8")) as { settings: { title: string } }).settings.title).toBe("Before");
  });

  it("holds each file to what an upload is, before anything is replaced", async () => {
    const backup = await exported();
    const file = (id: unknown, data: unknown) => ({ ...backup, settings: { title: "After" }, fontFiles: [{ id, data }] });
    const whole = "The fonts bundled in that file are invalid.";
    const damaged = "The font Fredoka in that file is damaged, or isn't one CtrlCenter takes. Nothing was imported.";
    for (const [what, body, why = damaged] of [
      ["a path for an id", file("../../evil", backup.fontFiles[0].data), whole],
      ["a page called a font", file(A, Buffer.from("<script>alert(1)</script>").toString("base64"))],
      ["a font cut short", file(A, woff2.subarray(0, 9000).toString("base64"))],
      ["nothing", file(A, "")],
      ["a number", file(A, 5), whole],
      ["one over 2 MB", file(A, Buffer.alloc(2 * 1024 * 1024 + 10).toString("base64"))],
      ["not a list", { ...backup, fontFiles: { [A]: "x" } }, whole],
    ] as [string, unknown, string?][]) {
      const res = await restore(body);
      expect(res.status, what).toBe(400);
      expect((await res.json()).error, what).toBe(why);
    }
    const bad = await restore({ ...backup, fonts: [{ id: "lora", name: "Not one" }] });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toMatch(/^The font "lora" in that file isn't valid/);
    expect((YAML.load(await fs.readFile(configPath, "utf8")) as { settings: { title: string } }).settings.title).toBe("Before");
  });

  it("writes no file its list doesn't name", async () => {
    const backup = await exported();
    const res = await restore({ ...backup, fontFiles: [...backup.fontFiles, { id: B, data: backup.fontFiles[0].data }] });
    expect(res.status).toBe(200);
    await expect(fs.access(fontFile(B))).rejects.toThrow();
  });
});
