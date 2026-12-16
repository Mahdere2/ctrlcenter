// What the Servarr family's lite entries share (#755): the Servarr API
// (v1), as Lidarr speaks it, read the same way for each (Readarr's went
// with it, #1129). Not a definition of its own.
import type { LiteDefinitionInput } from "./schema";

export const servarr = {
  group: "Downloads",
  intro: "The download queue, what's missing, and its health warnings.",
  credentials: "apiKey",
  liveMs: 60_000,
  auth: { type: "header", name: "X-Api-Key" },
  requests: {
    status: { path: "/api/v1/system/status" },
    queue: { path: "/api/v1/queue?pageSize=1" },
    missing: { path: "/api/v1/wanted/missing?pageSize=1", optional: true },
    health: { path: "/api/v1/health" },
  },
  probe: { from: "status", expect: "$.version", version: "$.version" },
  fields: [
    { label: "In the queue", from: "queue", path: "$.totalRecords" },
    { label: "Missing", from: "missing", path: "$.totalRecords" },
    { label: "Warnings", from: "health", path: "$[*].type", reduce: "count", where: '!= "ok"' },
  ],
  health: [
    { from: "health", path: "$[*].type", reduce: "count", where: '== "error"', test: "> 0", says: "{n} health {check is|checks are} failing" },
  ],
} satisfies Partial<LiteDefinitionInput>;
