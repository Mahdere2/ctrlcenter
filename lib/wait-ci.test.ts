import { describe, it, expect } from "vitest";
import { pickRun, isSetupStep, whyFailed } from "../scripts/wait-ci.mjs";

// scripts/wait-ci.mjs: a run waits for CI on its push in the foreground and
// reads why it failed in a few lines (daily-run skill, step 4).
describe("waiting for CI", () => {
  const run = (over: Record<string, unknown>) => ({
    path: ".github/workflows/ci.yml",
    head_branch: "develop",
    created_at: "2026-12-16T01:00:00Z",
    ...over,
  });

  it("goes by CI's own newest run, not another workflow's (#1106)", () => {
    const runs = [
      run({ id: 1 }),
      run({ id: 2, path: ".github/workflows/assign.yml", created_at: "2026-12-16T03:00:00Z" }),
      run({ id: 3, created_at: "2026-12-16T02:00:00Z" }),
    ];
    expect(pickRun(runs, null)?.id).toBe(3);
    expect(pickRun([run({ id: 4, head_branch: "main", created_at: "2026-12-16T04:00:00Z" }), ...runs], "develop")?.id).toBe(3);
    expect(pickRun([], null)).toBeNull();
  });

  it("tells a step that sets up the runner from one that tests the code", () => {
    expect(isSetupStep("Run npx playwright-core install --with-deps chromium")).toBe(true);
    expect(isSetupStep("Run npm ci")).toBe(true);
    expect(isSetupStep("Run actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1")).toBe(true);
    expect(isSetupStep("Run npm run smoke -- --shard 2/4")).toBe(false);
    expect(isSetupStep("Run npm test")).toBe(false);
    expect(isSetupStep(undefined)).toBe(false);
  });

  it("keeps the lines of a log that say why, without timestamps or colours", () => {
    const log = [
      "2026-12-16T01:51:14.2873197Z ##[group]Run npm test",
      "2026-12-16T01:51:15.0000000Z \x1b[32m✓\x1b[39m lib/a.test.ts (3 tests)",
      "2026-12-16T01:51:16.0000000Z  FAIL  node lib/config.test.ts > comment-preserving write",
      "2026-12-16T01:51:16.1000000Z AssertionError: expected 'a' to be 'b'",
      "2026-12-16T01:51:17.0000000Z ##[error]Process completed with exit code 1.",
    ].join("\n");
    expect(whyFailed(log)).toEqual([
      " FAIL  node lib/config.test.ts > comment-preserving write",
      "AssertionError: expected 'a' to be 'b'",
    ]);
  });

  it("falls back to the log's last lines when nothing in it says why", () => {
    const log = Array.from({ length: 40 }, (_, i) => `2026-12-16T01:00:00.0000000Z line ${i}`).join("\n");
    const why = whyFailed(log, 5);
    expect(why).toEqual(["line 35", "line 36", "line 37", "line 38", "line 39"]);
  });
});
