import { describe, it, expect, beforeAll, vi } from "vitest";
import { useScratchConfig, request, adminSession } from "@/lib/testing/routes";

let route: typeof import("./route");
let apps: typeof import("../route");
let session: string;

beforeAll(async () => {
  await useScratchConfig();
  vi.stubEnv("ADMIN_PASSWORD", "pw");
  route = await import("./route");
  apps = await import("../route");
  session = await adminSession();
});

// #775: only a push check goes without a URL, and one that can't says why.
describe("PUT /api/apps/[id]", () => {
  it("refuses another check for an app with no URL, in words the editor shows", async () => {
    const made = await apps.POST(request("/api/apps", { method: "POST", body: { name: "Nightly backup", checkType: "push" }, session }));
    expect(made.status).toBe(201);
    const { id, url } = (await made.json()) as { id: string; url: string };
    expect(url).toBe("");
    const put = (body: object) =>
      route.PUT(request(`/api/apps/${id}`, { method: "PUT", body, session }), { params: Promise.resolve({ id }) });
    const refused = await put({ checkType: "http" });
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as { error: string }).error).toBe("It needs a URL: only a push check can go without one");
    expect((await put({ checkType: "http", url: "https://nas.test" })).status).toBe(200);
    expect((await route.PUT(request("/api/apps/gone", { method: "PUT", body: { name: "x" }, session }), { params: Promise.resolve({ id: "gone" }) })).status).toBe(404);
  });
});
