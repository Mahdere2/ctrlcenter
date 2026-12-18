import { describe, expect, it } from "vitest";
import { parsePrometheus, parseSelector, selectSeries, seriesOf, type PromSelector } from "./prometheus";

// Prometheus's text exposition format (#818), as Traefik, Caddy and node
// exporter serve it.
const PAGE = `# HELP traefik_entrypoint_requests_total How many HTTP requests processed on an entrypoint.
# TYPE traefik_entrypoint_requests_total counter
traefik_entrypoint_requests_total{code="200",entrypoint="web",method="GET",protocol="http"} 41
traefik_entrypoint_requests_total{code="502",entrypoint="web",method="GET",protocol="http"} 3
traefik_entrypoint_requests_total{code="503",entrypoint="web",method="GET",protocol="http"} 1.5e+01
traefik_service_server_up{service="down@file",url="http://127.0.0.1:9"} 0
traefik_service_server_up{service="up@file",url="http://127.0.0.1:8081"} 1
node_load1 2.73
node_time_seconds 1.797599355348312e+09 1797599355000
go_gc_duration_seconds{quantile="0.5"} NaN
http_request_duration_seconds_bucket{le="+Inf"} +Inf
escaped{path="C:\\\\data",quote="say \\"hi\\"",lines="a\\nb"} 1
{"name.with.dots", zone="a"} 7
spaced { a = "1" , b="2", } 4
with_exemplar_total 5 # {trace_id="abc"} 1.0
`;

const sel = (s: string) => parseSelector(s) as PromSelector;

describe("the text format", () => {
  const samples = parsePrometheus(PAGE);

  it("reads each metric's series, its labels and its value", () => {
    expect(samples.traefik_entrypoint_requests_total).toHaveLength(3);
    expect(samples.traefik_entrypoint_requests_total[2]).toEqual({ labels: { code: "503", entrypoint: "web", method: "GET", protocol: "http" }, value: 15 });
    expect(samples.node_load1).toEqual([{ labels: {}, value: 2.73 }]);
  });

  it("leaves out a timestamp and an exemplar, and reads NaN and infinities", () => {
    expect(samples.node_time_seconds[0].value).toBe(1797599355.348312);
    expect(samples.with_exemplar_total[0].value).toBe(5);
    expect(samples.go_gc_duration_seconds[0].value).toBeNaN();
    expect(samples.http_request_duration_seconds_bucket[0]).toEqual({ labels: { le: "+Inf" }, value: Infinity });
  });

  it("unescapes label values, and takes a quoted name and spaces in the braces", () => {
    expect(samples.escaped[0].labels).toEqual({ path: "C:\\data", quote: 'say "hi"', lines: "a\nb" });
    expect(samples["name.with.dots"]).toEqual([{ labels: { zone: "a" }, value: 7 }]);
    expect(samples.spaced).toEqual([{ labels: { a: "1", b: "2" }, value: 4 }]);
  });

  it("skips what isn't a sample, and anything that isn't the format at all", () => {
    const odd = parsePrometheus('# EOF\nno_value\nbad{x=1} 2\nunclosed{x="1} 2\nname{} notanumber\nok 1\n<html>\n{"status":"ok"}\n');
    expect(Object.keys(odd)).toEqual(["ok"]);
    expect(Object.keys(parsePrometheus('{"data": [1, 2]}'))).toEqual([]);
  });

  it("keeps a metric named after an object's own properties as just a name", () => {
    const tricky = parsePrometheus("__proto__ 1\nconstructor 2\n");
    expect(tricky.__proto__).toEqual([{ labels: {}, value: 1 }]);
    expect(seriesOf(tricky, "constructor")).toEqual([{ labels: {}, value: 2 }]);
    expect(seriesOf(parsePrometheus("x 1"), "toString")).toBeUndefined();
  });
});

describe("selectors", () => {
  const samples = parsePrometheus(PAGE);
  const values = (s: string) => selectSeries(samples, sel(s))?.map((x) => x.value);

  it("pick a metric's series by exact labels and by whole-value patterns", () => {
    expect(values("traefik_entrypoint_requests_total")).toEqual([41, 3, 15]);
    expect(values('traefik_entrypoint_requests_total{code="200"}')).toEqual([41]);
    expect(values('traefik_entrypoint_requests_total{code!="200"}')).toEqual([3, 15]);
    expect(values('traefik_entrypoint_requests_total{code=~"5.."}')).toEqual([3, 15]);
    expect(values('traefik_entrypoint_requests_total{code!~"5..", method="GET"}')).toEqual([41]);
    // Anchored, as PromQL's are: "5" alone matches no code.
    expect(values('traefik_entrypoint_requests_total{code=~"5"}')).toEqual([]);
  });

  it("take a label a series doesn't have as empty", () => {
    expect(values('node_load1{host=""}')).toEqual([2.73]);
    expect(values('node_load1{host!=""}')).toEqual([]);
  });

  it("say whether the metric is reported at all, apart from matching nothing", () => {
    expect(selectSeries(samples, sel("missing_total"))).toBeUndefined();
    expect(selectSeries(samples, sel('node_load1{x="y"}'))).toEqual([]);
    expect(selectSeries(undefined, sel("node_load1"))).toBeUndefined();
    // A recording read back from JSON: a plain object.
    expect(selectSeries(JSON.parse(JSON.stringify(samples)), sel('traefik_service_server_up{service="down@file"}'))).toEqual([
      { labels: { service: "down@file", url: "http://127.0.0.1:9" }, value: 0 },
    ]);
  });

  it("take the escapes PromQL takes in a value", () => {
    expect(sel('metric{path=~"/api\\\\.v1", say="\\"hi\\""}').matchers.map((m) => m.value)).toEqual(["/api\\.v1", '"hi"']);
  });

  it("refuse what isn't a selector", () => {
    for (const bad of ["", "{code=\"1\"}", "metric{code}", "metric{code=1}", 'metric{code=~"("}', 'metric{code="1"', "metric extra", "$.path", 'metric{a="1" b="2"}', 'metric{path=~"/api\\.v1"}']) {
      expect(parseSelector(bad), bad).toHaveProperty("error");
    }
  });
});
