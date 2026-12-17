// What needs a look in a Home Assistant (#651), as the server and the
// browser both read it: nothing here talks to Home Assistant or needs Node,
// so the card, the page, the deck and the alerts say the same thing in the
// same words. Each problem comes as a sentence, for the deck's list, the
// Overview and the alerts, and as a line short enough for a card (34
// characters).
//
// Red is what needs fixing: Home Assistant in recovery mode, an
// integration that failed to set up, a repair at error or critical. Amber
// is worth a look: an integration that keeps retrying, safe mode, a repair
// at warning, a notification. An entity unavailable, a battery low or an
// update waiting is shown and counted, and is neither: most homes have a
// few of each all the time, and a card that's always amber is one nobody
// reads. Each can still send an alert, past a time the admin sets.
import type { HaEntry, HaPart, HomeAssistantSnapshot } from "./homeassistant";

// Below this, a battery is low (percent).
export const HA_BATTERY_LOW = 20;

const LINE = 34;
export const cutLine = (s: string) => (s.length > LINE ? `${s.slice(0, LINE - 1).trimEnd()}…` : s);
// "1,234", the same on the server and in every browser.
export const grouped = (n: number) => n.toLocaleString("en-US");
export const counted = (n: number, one: string, many = `${one}s`) => `${grouped(n)} ${n === 1 ? one : many}`;

export type HaProblem = { says: string; line: string; tone: "down" | "warn" };

type Health = Pick<HomeAssistantSnapshot, "recoveryMode" | "safeMode" | "integrations" | "unread" | "unreadWhy">;

// The words for an integration that isn't as it should be, and why where
// Home Assistant says. One that couldn't be unloaded is still running: it
// takes a restart of Home Assistant to load it afresh.
const why = (e: HaEntry) => (e.reason ? `: ${e.reason.replace(/[\s:.]+$/, "")}` : "");
export function entryIssue(e: HaEntry): string {
  if (e.state === "failed") return `${e.name} failed to set up${why(e)}`;
  if (e.state === "retrying") return `${e.name} can't set up, and Home Assistant keeps retrying${why(e)}`;
  return `${e.name} couldn't be unloaded, and is still running: restart Home Assistant to reload it`;
}

// The parts the WebSocket API didn't give, and why, in a sentence that
// says what to change: behind a proxy that doesn't pass WebSockets on, the
// repairs, notifications and integrations go unseen.
const PART_NAMES: Record<HaPart, string> = { repairs: "repairs", notifications: "notifications", integrations: "integrations" };
const listed = (words: string[]) => (words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
export function unreadIssue(d: Pick<HomeAssistantSnapshot, "unread" | "unreadWhy">): string | null {
  const parts = d.unread ?? [];
  if (parts.length === 0) return null;
  const byWhy = new Map<string, HaPart[]>();
  for (const p of parts) {
    const w = d.unreadWhy?.[p] ?? "Home Assistant didn't answer for them this time";
    byWhy.set(w, [...(byWhy.get(w) ?? []), p]);
  }
  return [...byWhy].map(([w, ps]) => `Home Assistant's ${listed(ps.map((p) => PART_NAMES[p]))} couldn't be read. ${w}`).join(". ");
}

// Everything wrong with it that isn't a repair or a notification (those
// are listed as they are, trouble.ts), each with its tone: red first.
export function haProblemList(d: Health): HaProblem[] {
  const out: HaProblem[] = [];
  if (d.recoveryMode) {
    out.push({ says: "Home Assistant is in recovery mode: its configuration didn't load", line: "Recovery mode: config didn't load", tone: "down" });
  }
  const failed = d.integrations.troubled.filter((e) => e.state === "failed");
  const retrying = d.integrations.troubled.filter((e) => e.state === "retrying");
  const stuck = d.integrations.troubled.filter((e) => e.state === "unloadFailed");
  const nFailed = Math.max(d.integrations.failed, failed.length);
  const nRetrying = Math.max(d.integrations.retrying, retrying.length);
  const nStuck = Math.max(d.integrations.unloadFailed, stuck.length);
  // A card's line leads with what's wrong, so a long name is what's cut.
  if (nFailed === 1 && failed[0]) out.push({ says: entryIssue(failed[0]), line: cutLine(`Failed to set up: ${failed[0].name}`), tone: "down" });
  else if (nFailed > 1) {
    out.push({
      says: `${failed[0] ? entryIssue(failed[0]) : "An integration failed to set up"}, and ${counted(nFailed - 1, "more integration", "more integrations")} did too`,
      line: `${nFailed} integrations failed to set up`,
      tone: "down",
    });
  }
  if (nRetrying === 1 && retrying[0]) out.push({ says: entryIssue(retrying[0]), line: cutLine(`Retrying setup: ${retrying[0].name}`), tone: "warn" });
  else if (nRetrying > 1) {
    out.push({
      says: `${retrying[0] ? entryIssue(retrying[0]) : "An integration can't set up"}, and ${counted(nRetrying - 1, "more integration is", "more integrations are")} retrying too`,
      line: `${nRetrying} integrations retrying setup`,
      tone: "warn",
    });
  }
  if (nStuck === 1 && stuck[0]) out.push({ says: entryIssue(stuck[0]), line: cutLine(`Couldn't unload: ${stuck[0].name}`), tone: "warn" });
  else if (nStuck > 1) {
    out.push({
      says: `${nStuck} integrations couldn't be unloaded, and are still running: restart Home Assistant to reload them`,
      line: `${nStuck} integrations couldn't unload`,
      tone: "warn",
    });
  }
  if (d.safeMode) out.push({ says: "Home Assistant is running in safe mode, without its custom integrations", line: "Safe mode: no custom integrations", tone: "warn" });
  // What couldn't be read is worth a look: a repair or an integration that
  // failed would go unseen.
  const unread = unreadIssue(d);
  if (unread) out.push({ says: unread, line: unreadLine(d)!, tone: "warn" });
  return out;
}

// The red problems in one sentence, for the deck's list and the Overview.
// Each starts with a name (Home Assistant's, an integration's), so none is
// lowered.
export function haTrouble(d: Health): string | undefined {
  const red = haProblemList(d).filter((p) => p.tone === "down");
  return red.length ? red.map((p) => p.says).join(", and ") : undefined;
}

// What it shows that the parts not read leave unsaid, in a card's line.
const PART_LINE = { repairs: "repairs", notifications: "notifications", integrations: "integrations" } as const;
export function unreadLine(d: Pick<HomeAssistantSnapshot, "unread">): string | null {
  const parts = d.unread ?? [];
  if (parts.length === 0) return null;
  const first = PART_LINE[parts[0]];
  return parts.length === 1 ? `Couldn't read its ${first}` : `${first.charAt(0).toUpperCase()}${first.slice(1)} and more unread`;
}
