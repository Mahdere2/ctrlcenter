// Bazarr (#1131): its API, with the key in a header. Its badges are what
// its sidebar counts: what's still missing subtitles, and the providers it
// has had to rest.
import { defineLite } from "./schema";

export const bazarr = defineLite({
  id: "bazarr",
  label: "Bazarr",
  tagline: "Subtitles",
  icon: "bazarr",
  group: "Downloads",
  intro: "The episodes and films still missing subtitles, the providers it has had to rest, and its health warnings.",
  placeholder: "http://192.168.1.10:6767",
  credentials: "apiKey",
  keyHint: "Bazarr → Settings → General → Security → API Key.",
  images: ["bazarr"],
  webPorts: [6767],
  liveMs: 60_000,
  auth: { type: "header", name: "X-API-KEY" },
  requests: {
    status: { path: "/api/system/status" },
    badges: { path: "/api/badges" },
    health: { path: "/api/system/health", optional: true },
  },
  probe: { from: "status", expect: "$.data.bazarr_version", version: "$.data.bazarr_version" },
  fields: [
    { label: "Episodes to subtitle", from: "badges", path: "$.episodes" },
    { label: "Films to subtitle", from: "badges", path: "$.movies" },
    { label: "Warnings", from: "health", path: "$.data[*]", reduce: "count" },
  ],
  health: [{ from: "badges", path: "$.providers", test: "> 0", says: "{n} {provider is|providers are} resting" }],
});
