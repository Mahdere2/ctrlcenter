// Reading a Prometheus /metrics endpoint, for the integration definitions
// (#818). Many services a home lab runs (Traefik, Caddy, node-exporter)
// report themselves in Prometheus's text exposition format rather than a
// JSON API. This parses that format into each metric's series, and picks
// series with a selector written as PromQL writes one:
// `traefik_entrypoint_requests_total{code=~"5.."}`. Pure, and safe for
// client components (the catalogue's schema checks selectors with it).

export type PromSeries = { labels: Record<string, string>; value: number };

// Each metric's series, by name. Built on a null prototype, so a metric
// named `__proto__` or `constructor` is only a name.
export type PromSamples = Record<string, PromSeries[]>;

type LabelMatcher = { label: string; op: "=" | "!=" | "=~" | "!~"; value: string; re: RegExp | null };
export type PromSelector = { name: string; matchers: LabelMatcher[] };

const METRIC_NAME = /^[A-Za-z_:][A-Za-z0-9_:]*/;
const LABEL_NAME = /^[A-Za-z_][A-Za-z0-9_]*/;

const skipSpaces = (s: string, i: number) => {
  while (s[i] === " " || s[i] === "\t") i++;
  return i;
};

// A double-quoted string from `at`, with the format's escapes (\\, \" and
// \n); null when it doesn't close. Another escape is taken as the character
// it escapes in a page a service serves, and refused (`strict`) in a
// selector, as PromQL refuses it: \. there was meant for a regular
// expression, where dropping its backslash would match any character.
function readQuoted(s: string, at: number, strict = false): { text: string; end: number } | null {
  let text = "";
  for (let i = at + 1; i < s.length; i++) {
    const c = s[i];
    if (c === '"') return { text, end: i + 1 };
    if (c === "\\" && i + 1 < s.length) {
      const next = s[++i];
      if (strict && !["\\", '"', "n"].includes(next)) return null;
      text += next === "n" ? "\n" : next;
    } else {
      text += c;
    }
  }
  return null;
}

// A sample's value as Go writes a float: digits and exponents, or +Inf,
// -Inf and NaN.
function parseValue(s: string): number | null {
  if (s === "+Inf" || s === "Inf") return Infinity;
  if (s === "-Inf") return -Infinity;
  if (s === "NaN") return NaN;
  if (!/^[+-]?(\d|\.\d)/.test(s)) return null;
  const n = Number(s);
  return Number.isNaN(n) ? null : n;
}

// One sample line: `name{label="value",…} value [timestamp]`. The name may
// instead be quoted inside the braces (`{"name.with.dots", label="v"}`), as
// the format allows names outside the classic characters. Null for a line
// that isn't one, which is skipped.
function parseSample(line: string): { name: string; series: PromSeries } | null {
  let name = "";
  let i = 0;
  const bare = METRIC_NAME.exec(line);
  if (bare) {
    name = bare[0];
    i = name.length;
  }
  const labels: Record<string, string> = Object.create(null);
  // Spaces may come between the name and its braces.
  if (line[skipSpaces(line, i)] === "{") {
    i = skipSpaces(line, i) + 1;
    for (;;) {
      i = skipSpaces(line, i);
      if (line[i] === "}") {
        i++;
        break;
      }
      let key: string;
      const quoted = line[i] === '"';
      if (quoted) {
        const q = readQuoted(line, i);
        if (!q) return null;
        key = q.text;
        i = q.end;
      } else {
        const l = LABEL_NAME.exec(line.slice(i));
        if (!l) return null;
        key = l[0];
        i += key.length;
      }
      i = skipSpaces(line, i);
      if (line[i] === "=") {
        i = skipSpaces(line, i + 1);
        if (line[i] !== '"') return null;
        const q = readQuoted(line, i);
        if (!q) return null;
        labels[key] = q.text;
        i = q.end;
      } else if (quoted && !name) {
        name = key;
      } else {
        return null;
      }
      i = skipSpaces(line, i);
      if (line[i] === ",") {
        i++;
        continue;
      }
      if (line[i] === "}") {
        i++;
        break;
      }
      return null;
    }
  }
  if (!name || !/^[ \t]/.test(line.slice(i))) return null;
  // The value, then a timestamp or an exemplar, which aren't read.
  const value = parseValue(line.slice(i).trim().split(/[ \t]+/)[0]);
  return value === null ? null : { name, series: { labels, value } };
}

export function parsePrometheus(text: string): PromSamples {
  const out: PromSamples = Object.create(null);
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const sample = parseSample(line);
    if (sample) (out[sample.name] ??= []).push(sample.series);
  }
  return out;
}

// A selector as PromQL writes one: a metric's name, and optionally its
// labels to match, `=` and `!=` exactly, `=~` and `!~` against a regular
// expression that has to match the whole value. A label a series doesn't
// have is an empty one, as in PromQL.
const SELECTORS = new Map<string, PromSelector | { error: string }>();
export function parseSelector(source: string): PromSelector | { error: string } {
  const known = SELECTORS.get(source);
  if (known) return known;
  const parsed = parseSelectorUncached(source.trim());
  if (SELECTORS.size < 500) SELECTORS.set(source, parsed);
  return parsed;
}

function parseSelectorUncached(src: string): PromSelector | { error: string } {
  const name = METRIC_NAME.exec(src)?.[0];
  if (!name) return { error: "A selector starts with the metric's name" };
  let i = name.length;
  const matchers: LabelMatcher[] = [];
  if (src[i] === "{") {
    i++;
    for (;;) {
      i = skipSpaces(src, i);
      if (src[i] === "}") {
        i++;
        break;
      }
      const label = LABEL_NAME.exec(src.slice(i))?.[0];
      if (!label) return { error: `A label name at position ${i + 1}` };
      i = skipSpaces(src, i + label.length);
      const op = (["=~", "!~", "!=", "="] as const).find((o) => src.startsWith(o, i));
      if (!op) return { error: `An operator (=, !=, =~ or !~) after ${label}` };
      i = skipSpaces(src, i + op.length);
      if (src[i] !== '"') return { error: `A quoted value after ${label}${op}` };
      const q = readQuoted(src, i, true);
      if (!q) return { error: `The value after ${label}${op} doesn't close, or escapes something other than \\\\, \\" or \\n` };
      i = q.end;
      let re: RegExp | null = null;
      if (op === "=~" || op === "!~") {
        try {
          re = new RegExp(`^(?:${q.text})$`);
        } catch {
          return { error: `Not a regular expression: ${q.text}` };
        }
      }
      matchers.push({ label, op, value: q.text, re });
      i = skipSpaces(src, i);
      if (src[i] === ",") i++;
      else if (src[i] !== "}") return { error: `A comma or } after ${label}${op}"${q.text}"` };
    }
  }
  if (i !== src.length) return { error: `Can't read the selector at position ${i + 1}` };
  return { name, matchers };
}

function matches(m: LabelMatcher, labels: Record<string, string>): boolean {
  const v = Object.hasOwn(labels, m.label) ? labels[m.label] : "";
  switch (m.op) {
    case "=":
      return v === m.value;
    case "!=":
      return v !== m.value;
    case "=~":
      return m.re!.test(v);
    default:
      return !m.re!.test(v);
  }
}

// The metric's series, whatever their labels; undefined when the reply
// doesn't report the metric at all (or isn't a parsed reply: a recording
// read back from JSON is a plain object).
export function seriesOf(samples: unknown, name: string): PromSeries[] | undefined {
  if (samples === null || typeof samples !== "object" || !Object.hasOwn(samples, name)) return undefined;
  const list = (samples as Record<string, unknown>)[name];
  return Array.isArray(list) ? (list as PromSeries[]) : undefined;
}

// The series a selector picks; undefined when the metric isn't reported.
export function selectSeries(samples: unknown, selector: PromSelector): PromSeries[] | undefined {
  const list = seriesOf(samples, selector.name);
  if (!list) return undefined;
  return list.filter((s) => s && typeof s === "object" && s.labels && typeof s.labels === "object" && selector.matchers.every((m) => matches(m, s.labels)));
}
