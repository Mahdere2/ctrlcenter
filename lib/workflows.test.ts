import { readdirSync, readFileSync } from "node:fs";
import { parse } from "yaml";
import { expect, it } from "vitest";

// A browser's install stalled on Ubuntu's mirror and held a pull request for
// half an hour, of the six hours GitHub gives a job that sets no limit (#1334).
it("gives every CI job a time limit, and a browser's install one of its own", () => {
  const none: string[] = [];
  for (const file of readdirSync(".github/workflows")) {
    const text = readFileSync(`.github/workflows/${file}`, "utf8");
    const { jobs } = parse(text) as { jobs: Record<string, { "runs-on"?: string; "timeout-minutes"?: number }> };
    // One that only calls another workflow has its jobs' limits.
    for (const [name, job] of Object.entries(jobs)) if (job["runs-on"] && !((job["timeout-minutes"] ?? 0) > 0)) none.push(`${file}: ${name}`);
    expect(text, file).not.toContain("playwright-core install");
  }
  expect(none).toEqual([]);
});
