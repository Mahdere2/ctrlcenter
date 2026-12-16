// The Unraid integration (#1133) checked against Unraid's published API
// schema, since Unraid itself can't run here. Each GraphQL document the
// client sends (lib/services/unraid-queries.ts) is parsed and validated
// against the schema, and the sample Unraid (scripts/fake-services.mjs) is
// run through it: each of its answers has to be the one a server with that
// schema gives for the same data, so a field it names, nests or spells
// wrong, an enum Unraid doesn't have, or a missing value Unraid always
// sends, fails here too.
//
// The schema is GPL-2.0-or-later, so it's downloaded each time and never
// kept in this repository (CLAUDE.md, Third-party licences).
//
//   node scripts/check-unraid-schema.mjs              the latest schema, and that of the
//                                                     oldest API the client reads (Unraid 7.2.0's)
//   node scripts/check-unraid-schema.mjs --ref <tag>  one release of unraid/api's instead
//
// .github/workflows/services.yml runs it weekly. Exits 1 and prints each
// error.
import { NoDeprecatedCustomRule, buildSchema, execute, parse, specifiedRules, validate } from "graphql";
import { isDeepStrictEqual } from "node:util";
import {
  UNRAID_DOCUMENTS,
  UNRAID_NEWER_THAN_OLDEST,
  UNRAID_NOTICE_LIMIT,
  UNRAID_OLDEST_API,
} from "../lib/services/unraid-queries.ts";
import { unraidAnswer, unraidRoot } from "./fake-services.mjs";

const schemaUrl = (ref) => `https://raw.githubusercontent.com/unraid/api/${encodeURIComponent(ref)}/api/generated-schema.graphql`;

async function download(ref) {
  const url = schemaUrl(ref);
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Couldn't download Unraid's schema at ${ref}: HTTP ${res.status} from ${url}`);
  return buildSchema(await res.text());
}

// What each document is sent with: the client's own limit, and a container
// of the sample's for the actions.
const sampleContainer = unraidRoot().docker.containers()[0].id;
const variablesOf = (doc) => (doc === "notifications" ? { limit: UNRAID_NOTICE_LIMIT } : doc.endsWith("Container") ? { id: sampleContainer } : {});

const where = (e) => (e.locations?.length ? ` (line ${e.locations[0].line})` : "");

// Each document's errors against one schema. Against the latest, a field
// Unraid has marked deprecated fails too: it's how a removal is announced.
function validateAll(schema, ref, { latest, skip = [] }) {
  const errors = [];
  const rules = latest ? [...specifiedRules, NoDeprecatedCustomRule] : specifiedRules;
  for (const [name, source] of Object.entries(UNRAID_DOCUMENTS)) {
    if (skip.includes(name)) continue;
    let document;
    try {
      document = parse(source);
    } catch (e) {
      errors.push(`${name}: doesn't parse: ${e.message}`);
      continue;
    }
    for (const e of validate(schema, document, rules)) errors.push(`${name} at ${ref}: ${e.message}${where(e)}`);
  }
  return errors;
}

// The first place two answers differ, as a path.
function difference(a, b, path = "data") {
  if (isDeepStrictEqual(a, b)) return null;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const found = difference(a[key], b[key], `${path}.${key}`);
      if (found) return found;
    }
  }
  return `${path}: the sample gives ${JSON.stringify(b)?.slice(0, 120)}, the schema ${JSON.stringify(a)?.slice(0, 120)}`;
}

// The sample's answer to each document against what the schema makes of
// the same data. Each from a fresh sample, as an action changes it.
async function checkSample(schema, ref) {
  const errors = [];
  const now = Date.now();
  for (const [name, source] of Object.entries(UNRAID_DOCUMENTS)) {
    const variableValues = variablesOf(name);
    const result = await execute({ schema, document: parse(source), rootValue: unraidRoot(undefined, now), variableValues });
    for (const e of result.errors ?? []) errors.push(`the sample's answer to ${name} at ${ref}: ${e.message} at ${e.path?.join(".") ?? "?"}`);
    // Through JSON, as both go over the wire.
    const expected = JSON.parse(JSON.stringify(result.data ?? null));
    const answered = JSON.parse(JSON.stringify(unraidAnswer(source, variableValues, undefined, now).data));
    const differs = difference(expected, answered);
    if (differs) errors.push(`the sample's answer to ${name} at ${ref} isn't Unraid's: ${differs}`);
  }
  return errors;
}

const args = process.argv.slice(2);
const at = args.indexOf("--ref");
const refs = at >= 0 ? [args[at + 1]] : ["main", UNRAID_OLDEST_API];
if (refs.some((r) => !r)) {
  console.error("Usage: node scripts/check-unraid-schema.mjs [--ref <tag or branch>]");
  process.exit(2);
}

let failed = false;
for (const ref of refs) {
  let schema;
  try {
    schema = await download(ref);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    failed = true;
    continue;
  }
  const latest = ref === "main";
  // The oldest API lacks what the client falls back from there.
  const skip = ref === UNRAID_OLDEST_API ? [...UNRAID_NEWER_THAN_OLDEST] : [];
  const errors = [...validateAll(schema, ref, { latest, skip }), ...(latest ? await checkSample(schema, ref) : [])];
  const checked = Object.keys(UNRAID_DOCUMENTS).length - skip.length;
  if (errors.length > 0) {
    failed = true;
    console.error(`Unraid's schema at ${ref}: ${errors.length} problem${errors.length === 1 ? "" : "s"}`);
    for (const e of errors) console.error(`  - ${e}`);
  } else {
    console.log(
      `Unraid's schema at ${ref}: ${checked} documents valid${skip.length ? ` (${skip.join(", ")} left out: the client falls back from it there)` : ""}${
        latest ? ", and the sample answers each as Unraid would" : ""
      }.`
    );
  }
}
process.exit(failed ? 1 : 0);
