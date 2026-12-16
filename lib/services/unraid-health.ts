// What's wrong with an Unraid (#1133), as the server and the browser both
// read it: nothing here talks to Unraid or needs Node, so the card, the
// page, the deck and the alerts say the same thing in the same words.
import type { UnraidDisk, UnraidParity, UnraidSnapshot } from "./unraid";

// Past this share used, the array is nearly full: red on its card, as a
// TrueNAS pool is.
export const UNRAID_FULL = 0.9;

// Each state the array can be in, in words: started, stopped, or stopped
// for a reason Unraid gives.
const ARRAY_STATES: Record<string, string> = {
  STARTED: "Started",
  STOPPED: "Stopped",
  NEW_ARRAY: "Stopped: a new array, not yet started",
  RECON_DISK: "Stopped: a disk to rebuild",
  DISABLE_DISK: "Stopped: a disk to disable",
  SWAP_DSBL: "Stopped: a parity swap to make",
  INVALID_EXPANSION: "Stopped: the expansion isn't valid",
  PARITY_NOT_BIGGEST: "Stopped: parity isn't the largest disk",
  TOO_MANY_MISSING_DISKS: "Stopped: too many disks are missing",
  NEW_DISK_TOO_SMALL: "Stopped: a new disk is too small",
  NO_DATA_DISKS: "Stopped: there are no data disks",
};
export const arrayStateWords = (state: string): string =>
  ARRAY_STATES[state] ?? (state ? `${state.charAt(0)}${state.slice(1).toLowerCase().replace(/_/g, " ")}` : "Unknown");

// "Parity check", or what runs in its place.
export const OPERATION_NAMES: Record<UnraidParity["operation"], string> = {
  check: "Parity check",
  sync: "Parity sync",
  rebuild: "Disk rebuild",
  clear: "Disk clear",
};

const errorsOf = (n: number) => `${n} error${n === 1 ? "" : "s"}`;

// What's wrong with one disk, in a sentence; null when nothing is.
export function diskIssue(d: UnraidDisk): string | null {
  if (d.problem && d.errors > 0) return `${d.label} is ${d.problem}, with ${errorsOf(d.errors)}`;
  if (d.problem) return `${d.label} is ${d.problem}`;
  if (d.errors > 0) return `${d.label} has ${errorsOf(d.errors)}`;
  return null;
}

// What the parity check found, in a sentence; null when it found nothing
// wrong. A disk rebuild or clear under way isn't a check of parity, so its
// count isn't one of parity errors. Once one has ended, Unraid no longer
// says what it was, only what it found and how it ended: a check, a parity
// sync or a rebuild, all of which Unraid counts sync errors for.
export function parityIssue(p: UnraidParity): string | null {
  if (p.running || p.paused) {
    if (p.operation === "rebuild" || p.operation === "clear") return null;
    return p.errors !== null && p.errors > 0 ? `The ${OPERATION_NAMES[p.operation].toLowerCase()} has found ${errorsOf(p.errors)} so far` : null;
  }
  if (p.errors !== null && p.errors > 0) return `The last parity check or sync found ${errorsOf(p.errors)}`;
  if (p.status === "FAILED") return "The last parity check or sync failed";
  return null;
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

// Everything on the card's red list, each a sentence: the array not
// started, the disks in trouble, what the parity check found, and the
// array nearly full. Its unread notifications are listed apart, as they
// are (trouble.ts).
export function unraidProblems(d: Pick<UnraidSnapshot, "array" | "disks" | "parity">): string[] {
  const out: string[] = [];
  if (!d.array.started) {
    const words = arrayStateWords(d.array.state);
    out.push(d.array.state === "STOPPED" ? "The array is stopped" : `The array isn't started: ${lower(words.replace(/^Stopped: /, ""))}`);
  }
  const disks = d.disks.map(diskIssue).filter((x): x is string => x !== null);
  if (disks.length === 1) out.push(disks[0]);
  else if (disks.length > 1) out.push(`${disks[0]}, and ${disks.length - 1} more disk${disks.length === 2 ? " has" : "s have"} a problem`);
  const parity = parityIssue(d.parity);
  if (parity) out.push(parity);
  const ratio = d.array.usedRatio;
  if (d.array.started && ratio !== null && ratio >= UNRAID_FULL) out.push(`The array is ${Math.round(ratio * 100)}% full`);
  return out;
}

// The problems as one sentence, for the deck's list and the Overview.
export function unraidTrouble(d: Pick<UnraidSnapshot, "array" | "disks" | "parity">): string | undefined {
  const parts = unraidProblems(d);
  return parts.length ? parts.map((x, i) => (i ? lower(x) : x)).join(", and ") : undefined;
}
