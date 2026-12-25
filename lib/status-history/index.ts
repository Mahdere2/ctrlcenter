// Persisted uptime history for the /status page, split by role (#290):
// aggregate.ts (pure helpers), store.ts (state + SQLite persistence),
// query.ts (the API payloads), db.ts (the SQLite schema and statements).
export * from "./aggregate";
export {
  loadHistory,
  openOutageStarts,
  hasHistory,
  lastRead,
  priorDownStreaks,
  recordResults,
  noteChecks,
  pruneHistory,
  PRUNE_GRACE_MS,
  flush,
  savePushes,
  setOutageNote,
  exportOutageNotes,
  importOutageNotes,
  parseLegacyHistory,
} from "./store";
export * from "./query";
