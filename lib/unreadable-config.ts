import { log } from "./log";

// What's logged while config.yaml can't be read (#264): the reason, once each
// time it changes and again each minute it goes on. A page load is several
// requests, each failing the same way, and anyone can send one. Only the
// message: an error's other fields can hold the file's text, secrets
// included (#858).
let lastNoted: { message: string; at: number } | null = null;
export function noteUnreadable(e: unknown): void {
  const message = e instanceof Error ? e.message : String(e);
  const now = Date.now();
  if (lastNoted && lastNoted.message === message && now - lastNoted.at < 60_000) return;
  lastNoted = { message, at: now };
  log.error(`CtrlCenter couldn't read its configuration, so it answers 503 until it can: ${message}`);
}
