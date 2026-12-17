// The Proxmox VE integration (#651) checked against Proxmox VE's published
// API schema, the one its API viewer shows, since Proxmox VE itself can't run
// here. Each read the client makes (lib/services/proxmox-paths.ts) is
// checked: its path has a GET an API token may call, every parameter it's
// sent with is one that GET takes, and every property it reads is one the
// answer has. So are the words the client takes from an enumeration (a
// resource's type, a node's status). And the sample Proxmox VE
// (scripts/fake-services.mjs) is run through it: every property of each of
// its answers has to be one the schema has, of its type and within its
// enumeration, and every property the schema always gives has to be there,
// so the sample can't say what Proxmox VE couldn't.
//
// The schema is AGPL-3.0, so it's downloaded each time and never kept in
// this repository (CLAUDE.md, Third-party licences): the latest from the API
// viewer Proxmox VE publishes, and the oldest the client reads from that
// version's documentation package (pve-docs) in Proxmox VE's own package
// repository, checked against the hash the repository's index gives it.
//
//   node scripts/check-proxmox-schema.mjs                  the latest, and Proxmox VE 8.0's
//   node scripts/check-proxmox-schema.mjs --docs <version>  one pve-docs package's instead, such as 9.0.4
//   node scripts/check-proxmox-schema.mjs --latest          the latest alone
//
// .github/workflows/services.yml runs it weekly. Exits 1 and prints each
// error. Needs tar with xz for a package's schema, as Ubuntu has.
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import { PROXMOX_NEWER_THAN_OLDEST, PROXMOX_OLDEST_DOCS, PROXMOX_READS, PROXMOX_WORDS } from "../lib/services/proxmox-paths.ts";
import { proxmoxAnswer } from "./fake-services.mjs";

const LATEST = "https://pve.proxmox.com/pve-docs/api-viewer/apidoc.js";
const REPO = "https://download.proxmox.com/debian/pve";
// Each major version's Debian release, where its packages are.
const SUITES = { 7: "bullseye", 8: "bookworm", 9: "trixie", 10: "forky" };
const VIEWER = "./usr/share/pve-docs/api-viewer/apidoc.js";

async function fetchOk(url, what) {
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`Couldn't download ${what}: HTTP ${res.status} from ${url}`);
  return res;
}

// The schema out of the API viewer's script: the array it opens with
// (`const apiSchema = [ … ];`), read to its closing bracket.
function schemaOf(source, from) {
  const start = source.indexOf("[", source.indexOf("apiSchema"));
  if (start < 0 || source.indexOf("apiSchema") < 0) throw new Error(`No API schema in ${from}`);
  let depth = 0;
  let quoted = false;
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") {
      depth--;
      if (depth === 0) return JSON.parse(source.slice(start, i + 1));
    }
  }
  throw new Error(`The API schema in ${from} doesn't end`);
}

// Each path's methods, by path.
function byPath(schema) {
  const out = new Map();
  const walk = (nodes) => {
    for (const n of nodes ?? []) {
      out.set(n.path, n.info ?? {});
      walk(n.children);
    }
  };
  walk(schema);
  return out;
}

// A pve-docs package's schema: its file named in the repository's index,
// downloaded, its hash checked, and the viewer's script read out of it.
async function packaged(version) {
  const suite = SUITES[Number(version.split(".")[0])];
  if (!suite) throw new Error(`No Debian release known for Proxmox VE ${version}`);
  const index = await (await fetchOk(`${REPO}/dists/${suite}/pve-no-subscription/binary-amd64/Packages`, `the ${suite} package index`)).text();
  // Matched as text, line by line: the version comes from the command line,
  // so it's never made into a pattern (CodeQL on #1142).
  const lines = (s) => s.split("\n");
  const stanza = index.split(/\n\n+/).find((s) => lines(s).includes("Package: pve-docs") && lines(s).includes(`Version: ${version}`));
  if (!stanza) throw new Error(`No pve-docs ${version} in Proxmox VE's ${suite} repository`);
  const file = /^Filename: (\S+)$/m.exec(stanza)?.[1];
  const sha = /^SHA256: ([0-9a-f]{64})$/m.exec(stanza)?.[1];
  if (!file || !sha) throw new Error(`pve-docs ${version}'s entry names no file or hash`);
  const deb = Buffer.from(await (await fetchOk(`${REPO}/${file}`, `pve-docs ${version}`)).arrayBuffer());
  if (crypto.createHash("sha256").update(deb).digest("hex") !== sha) throw new Error(`pve-docs ${version} isn't the file its index names`);
  // A .deb is an ar archive: its members one after another, each after a
  // 60-byte header with its name and size.
  if (deb.subarray(0, 8).toString("latin1") !== "!<arch>\n") throw new Error(`pve-docs ${version} isn't a Debian package`);
  for (let at = 8; at + 60 <= deb.length; ) {
    const name = deb.subarray(at, at + 16).toString("latin1").trim().replace(/\/$/, "");
    const size = Number(deb.subarray(at + 48, at + 58).toString("latin1").trim());
    const body = deb.subarray(at + 60, at + 60 + size);
    const how = { "data.tar.xz": "-J", "data.tar.zst": "--zstd", "data.tar.gz": "-z" }[name];
    if (how) {
      const tar = spawnSync("tar", [how, "-xOf", "-", VIEWER], { input: body, maxBuffer: 64 * 1024 * 1024 });
      if (tar.status !== 0) throw new Error(`Couldn't read the API viewer out of pve-docs ${version}: ${tar.stderr.toString().trim()}`);
      return tar.stdout.toString("utf8");
    }
    at += 60 + size + (size % 2);
  }
  throw new Error(`pve-docs ${version} has no data in it`);
}

// The properties of a GET's answer: an array's items', or the object's.
const answerProperties = (get) => (get.returns?.type === "array" ? get.returns.items?.properties : get.returns?.properties) ?? {};

// Each read against one schema. `skip` holds "read.property" pairs the
// schema doesn't document yet.
function checkReads(paths, label, skip = []) {
  const errors = [];
  for (const [name, read] of Object.entries(PROXMOX_READS)) {
    const get = paths.get(read.path)?.GET;
    if (!get) {
      errors.push(`${name}: ${read.path} has no GET in ${label}`);
      continue;
    }
    if (get.allowtoken !== 1) errors.push(`${name}: ${read.path} can't be called with an API token in ${label}`);
    const params = Object.keys(get.parameters?.properties ?? {});
    for (const p of read.params) if (!params.includes(p)) errors.push(`${name}: ${read.path} takes no parameter "${p}" in ${label}`);
    const props = answerProperties(get);
    for (const p of read.reads) {
      if (!(p in props) && !skip.includes(`${name}.${p}`)) errors.push(`${name}: ${read.path}'s answer has no "${p}" in ${label}`);
    }
  }
  for (const w of PROXMOX_WORDS) {
    const prop = answerProperties(paths.get(w.path)?.GET ?? {})[w.property];
    if (!prop?.enum) {
      errors.push(`${w.path}'s "${w.property}" names no values in ${label}`);
      continue;
    }
    for (const v of w.values) if (!prop.enum.includes(v)) errors.push(`${w.path}'s "${w.property}" has no "${v}" in ${label}: it's one of ${prop.enum.join(", ")}`);
  }
  return errors;
}

// Whether `value` is what `schema` says, by Proxmox VE's JSON: its
// booleans are 1 and 0 as often as true and false.
function conforms(value, schema, where, errors) {
  if (value === null || value === undefined) {
    errors.push(`${where}: missing`);
    return;
  }
  const type = schema.type;
  const ok =
    type === "array"
      ? Array.isArray(value)
      : type === "object"
        ? typeof value === "object" && !Array.isArray(value)
        : type === "boolean"
          ? value === true || value === false || value === 0 || value === 1
          : type === "integer"
            ? Number.isInteger(value)
            : type === "number"
              ? typeof value === "number" && Number.isFinite(value)
              : type === "string"
                ? typeof value === "string"
                : true;
  if (!ok) {
    errors.push(`${where}: ${JSON.stringify(value)?.slice(0, 60)} isn't ${type === "integer" ? "an" : "a"} ${type}`);
    return;
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${where}: "${value}" isn't one of ${schema.enum.join(", ")}`);
  if (typeof value === "number" && typeof schema.minimum === "number" && value < schema.minimum) errors.push(`${where}: ${value} is under ${schema.minimum}`);
  if (typeof value === "number" && typeof schema.maximum === "number" && value > schema.maximum) errors.push(`${where}: ${value} is over ${schema.maximum}`);
  if (type === "array" && schema.items) value.forEach((v, i) => conforms(v, schema.items, `${where}[${i}]`, errors));
  if (type === "object" && schema.properties) {
    for (const [key, v] of Object.entries(value)) {
      if (!(key in schema.properties)) {
        if (!schema.additionalProperties) errors.push(`${where}.${key}: not in the schema`);
        continue;
      }
      conforms(v, schema.properties[key], `${where}.${key}`, errors);
    }
    for (const [key, p] of Object.entries(schema.properties)) if (!p.optional && !(key in value)) errors.push(`${where}.${key}: missing, and always given`);
  }
}

// What the client sends each parameter as, for the sample to answer.
const SENT = { typefilter: "vzdump", since: 0, limit: 100, errors: 1, path: "/vms" };

// The sample's answer to each read against the schema's.
function checkSample(paths, label) {
  const errors = [];
  for (const [name, read] of Object.entries(PROXMOX_READS)) {
    const get = paths.get(read.path)?.GET;
    if (!get) continue;
    const query = new URLSearchParams(read.params.map((p) => [p, String(SENT[p])]));
    const { status, body } = proxmoxAnswer(read.path.replace("{node}", "pve1"), query);
    if (status !== 200) {
      errors.push(`the sample's answer to ${name}: HTTP ${status}`);
      continue;
    }
    const found = [];
    conforms(body.data, get.returns ?? {}, "data", found);
    for (const e of found.slice(0, 10)) errors.push(`the sample's answer to ${name} isn't Proxmox VE's in ${label}: ${e}`);
  }
  return errors;
}

const args = process.argv.slice(2);
const docsAt = args.indexOf("--docs");
if (docsAt >= 0 && !/^\d+\.\d+\.\d+$/.test(args[docsAt + 1] ?? "")) {
  console.error("Usage: node scripts/check-proxmox-schema.mjs [--latest | --docs <pve-docs version>]");
  process.exit(2);
}
const targets =
  docsAt >= 0 ? [{ docs: args[docsAt + 1] }] : args.includes("--latest") ? [{ docs: null }] : [{ docs: null }, { docs: PROXMOX_OLDEST_DOCS }];

let failed = false;
for (const { docs } of targets) {
  const label = docs ? `pve-docs ${docs}` : "the latest published";
  let paths;
  try {
    const source = docs ? await packaged(docs) : await (await fetchOk(LATEST, "Proxmox VE's API viewer")).text();
    paths = byPath(schemaOf(source, label));
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    failed = true;
    continue;
  }
  // An older release's schema doesn't yet document what the client reads
  // where it's given.
  const skip = docs ? [...PROXMOX_NEWER_THAN_OLDEST] : [];
  const errors = [...checkReads(paths, label, skip), ...(docs ? [] : checkSample(paths, label))];
  const reads = Object.keys(PROXMOX_READS).length;
  if (errors.length > 0) {
    failed = true;
    console.error(`Proxmox VE's API schema, ${label}: ${errors.length} problem${errors.length === 1 ? "" : "s"}`);
    for (const e of errors) console.error(`  - ${e}`);
  } else {
    console.log(
      `Proxmox VE's API schema, ${label}: ${reads} reads and ${PROXMOX_WORDS.length} enumerations valid${skip.length ? ` (${skip.join(", ")} read where given: it doesn't document them yet)` : ""}${
        docs ? "" : ", and the sample answers each as Proxmox VE would"
      }.`
    );
  }
}
process.exit(failed ? 1 : 0);
