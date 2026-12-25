// Each alert channel's recent deliveries (#567), so a channel that stayed
// quiet can be explained without the container log: what it was sent, what
// became of each (sent, being tried again, failed, waiting, held for quiet
// hours, dropped), and the alerts it skipped and why. Kept in
// alert-state.json (lib/alert-state.ts), so they outlast a restart: the last
// RECENT_PER_CHANNEL deliveries and, apart, the last SKIPPED_PER_CHANNEL
// skips, so a channel narrowed to a few apps doesn't lose its deliveries to
// every other app's alerts.
import { loadAlertState, readBook, writeBook } from "./alert-state";

import { RECENT_PER_CHANNEL, SKIPPED_PER_CHANNEL, type ChannelLog, type DeliveryEntry, type DeliveryOutcome } from "./delivery-log-shape";
export * from "./delivery-log-shape";

const TEXT_MAX = 200;

const OUTCOMES = new Set<DeliveryOutcome>(["sent", "retrying", "failed", "waiting", "dropped", "held", "skipped"]);

function isEntry(v: unknown): v is DeliveryEntry {
  const e = v as DeliveryEntry | null;
  return (
    !!e &&
    typeof e === "object" &&
    typeof e.at === "number" &&
    typeof e.what === "string" &&
    typeof e.detail === "string" &&
    OUTCOMES.has(e.outcome) &&
    (e.ref === undefined || typeof e.ref === "string") &&
    (e.until === undefined || typeof e.until === "number")
  );
}

function isLog(v: unknown): v is ChannelLog {
  const l = v as ChannelLog | null;
  return !!l && typeof l === "object" && Array.isArray(l.recent) && Array.isArray(l.skipped);
}

// A log read back from a hand-edited or older file keeps only what it can.
const clean = (l: ChannelLog): ChannelLog => ({
  recent: l.recent.filter(isEntry).slice(0, RECENT_PER_CHANNEL),
  skipped: l.skipped.filter(isEntry).slice(0, SKIPPED_PER_CHANNEL),
});

// The lines still being written. Some are written without waiting (a
// channel that skipped an alert, a note in a down alert's place), from code
// that can't wait; what sends alerts waits for them all before it returns,
// so none lands after it, in state that has since moved on: in a test, the
// next test's, which it once wiped (a CI flake of "keeps one line per
// delivery ... through a restart").
const writing = new Set<Promise<void>>();
export async function deliveryRecordsWritten(): Promise<void> {
  while (writing.size > 0) await Promise.all([...writing]);
}

// Add a line to a channel's log, newest first, or update the one with the
// same `ref`. Loads the state first: the whole file is rewritten, so a write
// before it was read would lose the other books. Never throws.
// `inPlace`: a line this one updates stays where it is, when it is, as it's
// no news.
export function recordDelivery(channel: string, entry: DeliveryEntry, { inPlace = false } = {}): Promise<void> {
  const line = record(channel, entry, inPlace);
  writing.add(line);
  const done = () => void writing.delete(line);
  line.then(done, done);
  return line;
}

async function record(channel: string, entry: DeliveryEntry, inPlace: boolean): Promise<void> {
  await loadAlertState();
  const book = readBook("sent", isLog);
  const log = clean(book.get(channel) ?? { recent: [], skipped: [] });
  const line = { ...entry, what: entry.what.slice(0, TEXT_MAX), detail: entry.detail.slice(0, TEXT_MAX) };
  if (line.outcome === "skipped") {
    log.skipped = [line, ...log.skipped].slice(0, SKIPPED_PER_CHANNEL);
  } else if (inPlace && line.ref !== undefined && log.recent.some((e) => e.ref === line.ref)) {
    log.recent = log.recent.map((e) => (e.ref === line.ref ? { ...line, at: e.at } : e));
  } else {
    // An updated line moves to the top, as its newest news (#655): the
    // row's "last delivery" reads the first line, and a retry that was then
    // dropped mustn't hide below a later held event.
    const rest = line.ref === undefined ? log.recent : log.recent.filter((e) => e.ref !== line.ref);
    log.recent = [line, ...rest].slice(0, RECENT_PER_CHANNEL);
  }
  book.set(channel, log);
  writeBook("sent", book, { soon: true });
}

const isKept = (v: unknown): v is { kept: true } => (v as { kept?: unknown } | null)?.kept === true;

// Every channel's log, for the Alerts page. Only the channels still
// configured are asked for, so a removed one's log is never shown. A line
// says when what it's about is still kept to go out (#875).
export async function deliveryLogs(channels: readonly string[]): Promise<Record<string, ChannelLog>> {
  await loadAlertState();
  const book = readBook("sent", isLog);
  const kept = readBook("deliveries", isKept);
  const read = ({ recent, skipped }: ChannelLog): ChannelLog => ({
    recent: recent.map((e) => (e.ref !== undefined && kept.has(e.ref) ? { ...e, kept: true } : e)),
    skipped,
  });
  return Object.fromEntries(channels.flatMap((id) => (book.has(id) ? [[id, read(clean(book.get(id)!))]] : [])));
}

// Forget the logs of channels no longer configured, so they don't ride
// along in the file forever.
export async function pruneDeliveryLogs(channels: readonly string[]): Promise<void> {
  await loadAlertState();
  const keep = new Set(channels);
  const book = readBook("sent", isLog);
  let changed = false;
  for (const id of book.keys()) {
    if (!keep.has(id)) {
      book.delete(id);
      changed = true;
    }
  }
  if (changed) writeBook("sent", book);
}
