// What a channel's delivery log holds (#567), and how much of it: safe on
// the client, which shows it; the log itself is lib/delivery-log.ts.

export type DeliveryOutcome = "sent" | "retrying" | "failed" | "waiting" | "dropped" | "held" | "skipped";

// One delivery as the channel's log keeps it. `ref` ties it to a delivery
// waiting to be tried again (#565), so each later try updates its line
// rather than adding one.
export type DeliveryEntry = {
  at: number;
  what: string;
  outcome: DeliveryOutcome;
  detail: string;
  ref?: string;
  // The channel couldn't take it, and it's kept to go out once something
  // gets through (#875): read from what's kept, not recorded with the line.
  kept?: true;
  // When a held one's summary goes out, told in its reader's own time.
  until?: number;
};

export type ChannelLog = { recent: DeliveryEntry[]; skipped: DeliveryEntry[] };

// A held delivery's detail; `until` says when, where the log is read.
export const HELD = "quiet hours, in the next summary";

// A dropped delivery's detail when the channel couldn't take it, as against
// one it no longer wanted (switched off, narrowed, quiet hours): the
// Overview tells a failing channel by these (#753).
export const GAVE_UP = "after an hour: ";
export const TOO_MANY = "too many waiting to be tried again";

// How long what a channel couldn't take is kept, to be sent once a test
// gets through (#875, lib/alerts.ts).
export const KEPT_FOR_MS = 24 * 60 * 60_000;

export const RECENT_PER_CHANNEL = 20;
export const SKIPPED_PER_CHANNEL = 10;
