// Tdarr (#1131): its server's API. Open unless its sign-in is on, when it
// takes one of its API keys in a header.
import { defineLite } from "./schema";

export const tdarr = defineLite({
  id: "tdarr",
  label: "Tdarr",
  tagline: "Transcoding",
  icon: "tdarr",
  group: "Media",
  intro: "How many files it has transcoded and checked, the files it knows, and what's waiting in its queue.",
  placeholder: "http://192.168.1.10:8265",
  credentials: "apiKey",
  keyOptional: true,
  keyHint: "Leave it blank unless Tdarr's sign-in is on (its auth setting). Then one of its API keys.",
  images: ["tdarr"],
  webPorts: [8265],
  liveMs: 60_000,
  auth: { type: "header", name: "x-api-key" },
  requests: {
    status: { path: "/api/v2/status" },
    stats: {
      path: "/api/v2/cruddb",
      method: "POST",
      body: { data: { collection: "StatisticsJSONDB", mode: "getById", docID: "statistics", obj: {} } },
    },
  },
  probe: { from: "status", expect: "$.version", version: "$.version" },
  fields: [
    { label: "Transcoded", from: "stats", path: "$.totalTranscodeCount", format: "compact" },
    { label: "Health checked", from: "stats", path: "$.totalHealthCheckCount", format: "compact" },
    { label: "Files", from: "stats", path: "$.totalFileCount", format: "compact" },
    { label: "Queued", from: "stats", path: "$.DBQueue" },
  ],
  health: [{ from: "status", path: "$.status", test: '!= "good"', says: "Its server says it isn't well" }],
});
