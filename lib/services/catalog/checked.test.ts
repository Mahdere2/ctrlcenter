import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LITE_CATALOG, LITE_IDS, type LiteServiceId } from ".";
import { mapLiteSnapshot } from "../lite";
import { RECIPES, UNCHECKED } from "../../../scripts/real-service.mjs";

// What each catalogue service answered when it was run for real
// (scripts/real-service.mjs --record), read back through today's definition:
// a change to a definition that the real service's answers no longer fit
// fails here, without the service running.
const DIR = path.join(import.meta.dirname, "checked");
const recordings = readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => ({ file: f, ...JSON.parse(readFileSync(path.join(DIR, f), "utf8")) }));

describe("the catalogue, checked against the real services", () => {
  it("has a recipe or a reason for every service, and a recording for every recipe", () => {
    for (const id of LITE_IDS) {
      const recipe = id in RECIPES;
      expect(recipe || id in UNCHECKED, `${id}: give it a recipe in scripts/real-service.mjs, or say in UNCHECKED why it can't have one`).toBe(true);
      expect(recipe && id in UNCHECKED, `${id} has a recipe and a reason not to`).toBe(false);
      if (recipe) expect(recordings.map((r) => r.service), `${id}: record it with node scripts/real-service.mjs ${id} --record`).toContain(id);
    }
  });

  it.each(recordings.map((r) => [r.service, r] as const))("%s's recorded answers still fit its definition", (_, r) => {
    expect(r.file).toBe(`${r.service}.json`);
    expect(r.version, "the version it was checked against").not.toBe("");
    expect(r.date).toMatch(/^\d{4}-\d\d-\d\d$/);
    const def = LITE_CATALOG[r.service as LiteServiceId];
    for (const name of new Set([...def.fields, ...def.health].map((m) => m.from))) {
      if (!def.requests[name].optional) expect(r.replies[name], `${name} isn't in the recording`).not.toBeUndefined();
    }
    const snapshot = mapLiteSnapshot(def, r.replies);
    expect(snapshot.fields.map((f) => f.label)).toEqual(def.fields.map((f) => f.label));
  });
});
