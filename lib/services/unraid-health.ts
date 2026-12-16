// What's wrong with an Unraid (#1133), as the server and the browser both
// read it: nothing here talks to Unraid or needs Node, so the card, the
// page, the deck and the alerts say the same thing in the same words. Each
// problem comes as a sentence, for the deck's list, the Overview and the
// alerts, and as a line short enough for a card (34 characters).
import type { UnraidArray, UnraidDisk, UnraidDiskKind, UnraidParity, UnraidSnapshot, UnraidUnlisted } from "./unraid";

// Past this share used, the array is nearly full: red on its card, as a
// TrueNAS pool is. The array's share, not a disk's: Unraid fills its data
// disks one after another by design, so one disk nearly full is how it's
// meant to be.
export const UNRAID_FULL = 0.9;

// A card's line is 34 characters (glances.ts).
const LINE = 34;
const cut = (s: string) => (s.length > LINE ? `${s.slice(0, LINE - 1)}…` : s);

// "123,456", the same on the server and in every browser.
export const grouped = (n: number) => n.toLocaleString("en-US");
const errorsOf = (n: number) => `${grouped(n)} error${n === 1 ? "" : "s"}`;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

// Why an array that isn't started isn't, as Unraid gives it, in a line.
const WHY_STOPPED: Record<string, string> = {
  STOPPED: "The array is stopped",
  RECON_DISK: "A disk is waiting to be rebuilt",
  DISABLE_DISK: "A disk is waiting to be disabled",
  SWAP_DSBL: "A parity swap is waiting",
  INVALID_EXPANSION: "The expansion isn't valid",
  PARITY_NOT_BIGGEST: "Parity isn't the largest disk",
  TOO_MANY_MISSING_DISKS: "Too many disks are missing",
  NEW_DISK_TOO_SMALL: "A new disk is too small",
};

// A server that hasn't been set up yet: no array, or one never started,
// and no disk assigned anywhere, a pool's included. Not a fault, so not
// red: there's nothing yet to be wrong with. Unraid 7 runs on pools alone,
// so "no data disks" with a pool assigned is a server in use, and stopped
// is as red there as anywhere (#1133's review).
const NOT_SET_UP = new Set(["NEW_ARRAY", "NO_DATA_DISKS"]);
export const arraySetUp = (d: { array: Pick<UnraidArray, "state">; disks: readonly unknown[] }) => !NOT_SET_UP.has(d.array.state) || d.disks.length > 0;

// The array's state in words: started, not set up yet, or stopped and why.
export function arrayStateWords(state: string): string {
  if (state === "STARTED") return "Started";
  if (NOT_SET_UP.has(state)) return state === "NEW_ARRAY" ? "Not started yet: a new array" : "Not set up yet: no data disks";
  const why = WHY_STOPPED[state];
  if (why) return state === "STOPPED" ? "Stopped" : `Stopped: ${lower(why)}`;
  return state ? `${state.charAt(0)}${state.slice(1).toLowerCase().replace(/_/g, " ")}` : "Unknown";
}

// "Parity check", or what runs in its place.
export const OPERATION_NAMES: Record<UnraidParity["operation"], string> = {
  check: "Parity check",
  sync: "Parity sync",
  rebuild: "Disk rebuild",
  clear: "Disk clear",
};

// What's wrong with a disk, by its status: in a sentence's words, short
// words for a line, and a chip's. Null for one that's fine. A disk waiting
// for a rebuild (or a parity disk for a sync) says it's under way while one
// runs. A status this doesn't know isn't taken for a problem.
export type DiskState = { says: string; short: string; pill: string };
export function diskState(d: { status: string; kind: UnraidDiskKind }, parity?: Pick<UnraidParity, "running" | "paused" | "operation"> | null): DiskState | null {
  const syncing = !!parity && (parity.running || parity.paused) && (parity.operation === "rebuild" || parity.operation === "sync");
  const rebuilding: DiskState =
    d.kind === "parity" ? { says: "being synced", short: "being synced", pill: "Syncing" } : { says: "being rebuilt", short: "being rebuilt", pill: "Rebuilding" };
  switch (d.status) {
    case "DISK_NP_MISSING":
      return { says: "missing", short: "missing", pill: "Missing" };
    case "DISK_WRONG":
      return { says: "the wrong disk for its slot", short: "the wrong disk", pill: "Wrong disk" };
    case "DISK_DSBL":
      return { says: "disabled", short: "disabled", pill: "Disabled" };
    case "DISK_NP_DSBL":
      return { says: "disabled and missing", short: "disabled and missing", pill: "Disabled, missing" };
    case "DISK_DSBL_NEW":
      return syncing ? rebuilding : { says: "replaced, waiting to be rebuilt", short: "waiting to be rebuilt", pill: "Replaced" };
    case "DISK_INVALID":
      if (syncing) return rebuilding;
      return d.kind === "parity"
        ? { says: "out of sync, waiting for a parity sync", short: "out of sync", pill: "Out of sync" }
        : { says: "waiting to be rebuilt", short: "waiting to be rebuilt", pill: "To rebuild" };
    default:
      return null;
  }
}

// What's wrong with one disk, in a sentence; null when nothing is.
export function diskIssue(d: UnraidDisk, parity?: UnraidParity | null): string | null {
  const state = diskState(d, parity);
  if (state && d.errors > 0) return `${d.label} is ${state.says}, with ${errorsOf(d.errors)}`;
  if (state) return `${d.label} is ${state.says}`;
  if (d.errors > 0) return `${d.label} has ${errorsOf(d.errors)}`;
  return null;
}

// The same, in a card's line.
function diskLine(d: UnraidDisk, parity?: UnraidParity | null): string | null {
  const state = diskState(d, parity);
  if (state) return cut(`${d.label} is ${state.short}`);
  if (d.errors > 0) return cut(`${d.label} has ${errorsOf(d.errors)}`);
  return null;
}

// What the parity check found, in a sentence; null when it found nothing
// wrong. A disk rebuild or clear under way isn't a check of parity, so its
// count isn't one of parity errors. Once one has ended, Unraid no longer
// says what it was, only what it found and how it ended: a check, a parity
// sync or a rebuild, all of which Unraid counts sync errors for. One
// cancelled or failed says so, and where it stopped, so what it found isn't
// taken for a whole check's.
export function parityIssue(p: UnraidParity): string | null {
  if (p.running || p.paused) {
    if (p.operation === "rebuild" || p.operation === "clear") return null;
    return p.errors !== null && p.errors > 0 ? `The ${OPERATION_NAMES[p.operation].toLowerCase()} has found ${errorsOf(p.errors)} so far` : null;
  }
  const at = p.progress !== null ? ` at ${p.progress}%` : "";
  const found = p.errors !== null && p.errors > 0 ? errorsOf(p.errors) : null;
  if (p.status === "FAILED") return `The last parity check or sync failed${at}${found ? `, having found ${found}` : ""}`;
  if (p.status === "CANCELLED") return found ? `The last parity check or sync was cancelled${at}, having found ${found}` : null;
  if (found) return `The last parity check or sync found ${found}`;
  return null;
}

function parityLine(p: UnraidParity): string | null {
  if (!parityIssue(p)) return null;
  if (p.running || p.paused) return cut(`${OPERATION_NAMES[p.operation]}: ${errorsOf(p.errors ?? 0)}`);
  const at = p.progress !== null ? ` at ${p.progress}%` : "";
  const found = p.errors ? `: ${errorsOf(p.errors)}` : "";
  if (p.status === "FAILED") return cut(`Parity failed${at}${found}`);
  if (p.status === "CANCELLED") return cut(`Parity stopped${at}${found}`);
  return cut(`Last check or sync${found}`);
}

type Health = Pick<UnraidSnapshot, "array" | "disks" | "parity"> & { unlisted?: UnraidUnlisted };

// The disks Unraid counts as missing or disabled that its lists leave out,
// each kind as a sentence and a line. Unraid's count names none of them:
// its own Main page does.
export function unlistedIssues(u: UnraidUnlisted | undefined): { key: "missing" | "disabled"; says: string; line: string }[] {
  if (!u) return [];
  const one = (n: number, what: string) => `${n} disk${n === 1 ? " is" : "s are"} ${what}`;
  return [
    ...(u.missing > 0 ? [{ key: "missing" as const, says: `${one(u.missing, "missing")} (Unraid's Main page names ${u.missing === 1 ? "it" : "them"})`, line: one(u.missing, "missing") }] : []),
    ...(u.disabled > 0
      ? [{ key: "disabled" as const, says: `${one(u.disabled, "disabled and not present")}, ${u.disabled === 1 ? "its" : "their"} contents emulated (Unraid's Main page names ${u.disabled === 1 ? "it" : "them"})`, line: one(u.disabled, "disabled") }]
      : []),
  ];
}

// Everything on the card's red list, each as a sentence and as a card's
// line: the array not started, the disks in trouble, what the parity check
// found, and the array nearly full. Its unread notifications are listed
// apart, as they are (trouble.ts). A server not set up yet has none.
// The array not started, in a sentence and a line; null while it is, and
// for a server not set up yet.
export function arrayIssue(d: { array: Pick<UnraidArray, "state" | "started">; disks: readonly unknown[] }): { says: string; line: string } | null {
  const a = d.array;
  if (a.started || !arraySetUp(d)) return null;
  const why = WHY_STOPPED[a.state];
  return a.state === "STOPPED" || !why
    ? { says: "The array is stopped", line: "The array is stopped" }
    : { says: `The array isn't started: ${lower(why)}`, line: why };
}

export function unraidProblemList(d: Health): { says: string; line: string }[] {
  const out: { says: string; line: string }[] = [];
  const a = d.array;
  const stopped = arrayIssue(d);
  if (stopped) out.push(stopped);
  const disks = d.disks.filter((x) => diskIssue(x, d.parity) !== null);
  if (disks.length === 1) out.push({ says: diskIssue(disks[0], d.parity)!, line: diskLine(disks[0], d.parity)! });
  else if (disks.length > 1) {
    const rest = disks.length - 1;
    out.push({
      says: `${diskIssue(disks[0], d.parity)}, and ${rest} more disk${rest === 1 ? " has" : "s have"} a problem`,
      line: `${disks.length} disks have a problem`,
    });
  }
  for (const u of unlistedIssues(d.unlisted)) out.push({ says: u.says, line: cut(u.line) });
  const parity = parityIssue(d.parity);
  if (parity) out.push({ says: parity, line: parityLine(d.parity)! });
  if (a.started && a.usedRatio !== null && a.usedRatio >= UNRAID_FULL) {
    const pct = Math.round(a.usedRatio * 100);
    out.push({ says: `The array is ${pct}% full`, line: `The array is ${pct}% full` });
  }
  return out;
}

export const unraidProblems = (d: Health): string[] => unraidProblemList(d).map((p) => p.says);

// The problems as one sentence, for the deck's list and the Overview.
export function unraidTrouble(d: Health): string | undefined {
  const parts = unraidProblems(d);
  return parts.length ? parts.map((x, i) => (i ? lower(x) : x)).join(", and ") : undefined;
}
