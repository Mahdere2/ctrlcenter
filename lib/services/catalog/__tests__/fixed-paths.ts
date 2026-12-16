// How a definition's paths meet what a real service answered, for the checks
// against real services (scripts/real-service.mjs). A count over an empty
// list reads 0 whatever the path below it says, so a reading alone can't
// tell a right path from a wrong one. Two things can be told:
// - found: the part of the path before any `*` is in the reply. A misnamed
//   container (`$.WRONGlibraries[*]`) isn't, empty or not.
// - tried: a `*` met something to read, so the path below it was tried
//   too. A new service with nothing in it leaves those untried.
import { parseLitePath, readPath } from "../../lite-path";
import type { LiteDefinition } from "../schema";

export type PathReading = { what: string; field: boolean; from: string; found: boolean; tried: boolean };

const filled = (v: unknown) => (Array.isArray(v) ? v.length > 0 : typeof v === "object" && v !== null && Object.keys(v).length > 0);

export function readPaths(def: LiteDefinition, replies: Record<string, unknown>): PathReading[] {
  const measures = [
    ...def.fields.map((m) => ({ what: m.label, field: true, m })),
    ...def.health.map((m, i) => ({ what: `health rule ${i + 1} (${m.says})`, field: false, m })),
  ];
  return measures.map(({ what, field, m }) => {
    let found = false;
    let tried = false;
    for (const source of [m.path].flat()) {
      const steps = parseLitePath(source);
      if (!Array.isArray(steps)) continue;
      const star = steps.indexOf("*");
      const [at] = readPath(replies[m.from], star < 0 ? steps : steps.slice(0, star));
      if (at === undefined) continue;
      found = true;
      if (star < 0 || filled(at)) tried = true;
    }
    return { what, field, from: m.from, found, tried };
  });
}

// The readings a definition's requests must answer: a request marked
// optional may have answered nothing, and its fields with it.
export const owed = (def: LiteDefinition, replies: Record<string, unknown>, r: PathReading) =>
  !def.requests[r.from]?.optional || replies[r.from] !== undefined;
