// What's wrong with a Proxmox VE cluster (#651), as the server and the
// browser both read it: nothing here talks to Proxmox VE or needs Node, so
// the card, the page, the deck and the alerts say the same thing in the same
// words. Each problem comes as a sentence, for the deck's list, the
// Overview and the alerts, and as a line short enough for a card (34
// characters).
//
// Red: the cluster without quorum, a node offline, a guest in HA's error
// state, a storage nearly full, and the last backup of a job or a guest
// failed. A guest that's stopped isn't a problem: it's often meant to be.
import type { ProxmoxBackup, ProxmoxGuest, ProxmoxGuestRef, ProxmoxSnapshot, ProxmoxStorage } from "./proxmox";

// How far back the backups and failed tasks are read: two weeks, so a
// weekly job's failure is still there when the next week's runs.
export const PROXMOX_BACKUP_DAYS = 14;

// HA's error state: "Service is disabled because of LRM errors. Needs
// manual intervention" (Proxmox VE's HA manager documentation).
export const haFailed = (g: Pick<ProxmoxGuest, "ha">) => g.ha === "error";

// Past this share used, a storage is nearly full: red on its card, as a
// TrueNAS pool and an Unraid array are. Its alert clears below
// PROXMOX_FULL_CLEARS, so one hovering at the line doesn't come and go.
export const PROXMOX_FULL = 0.9;
export const PROXMOX_FULL_CLEARS = 0.88;

// A card's line is 34 characters (glances.ts).
const LINE = 34;
const cut = (s: string) => (s.length > LINE ? `${s.slice(0, LINE - 1)}…` : s);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

// "VM 101", "CT 105": how Proxmox VE's own tree names a guest by its id.
export const guestId = (g: Pick<ProxmoxGuestRef, "kind" | "vmid">) => `${g.kind === "qemu" ? "VM" : "CT"} ${g.vmid}`;
// "web (VM 101)".
export const guestName = (g: Pick<ProxmoxGuestRef, "kind" | "vmid" | "name">) => `${g.name} (${guestId(g)})`;

// What a backup was of: a node's job, or one guest.
export function backupOf(b: Pick<ProxmoxBackup, "vmid" | "guest" | "node">): string {
  if (b.vmid === null) return `on ${b.node}`;
  return b.guest ? `of ${b.guest} (${b.vmid})` : `of guest ${b.vmid}`;
}
// The same as what ran: "a backup job on pve1", "the backup of web (101)".
export const backupRun = (b: Pick<ProxmoxBackup, "vmid" | "guest" | "node">) => (b.vmid === null ? `a backup job on ${b.node}` : `the backup ${backupOf(b)}`);

// A storage as its own page and alerts name it: a node's own with its node.
export const storageName = (s: Pick<ProxmoxStorage, "name" | "node">) => (s.node ? `${s.name} on ${s.node}` : s.name);

export const storageFull = (s: Pick<ProxmoxStorage, "usedRatio">) => s.usedRatio !== null && s.usedRatio >= PROXMOX_FULL;

type Health = Pick<ProxmoxSnapshot, "cluster" | "nodes" | "haErrors" | "storages" | "backups">;

export type ProxmoxProblem = { says: string; line: string };

// Everything on the card's red list, each as a sentence and as a card's
// line, the most far-reaching first.
export function proxmoxProblemList(d: Health): ProxmoxProblem[] {
  const out: ProxmoxProblem[] = [];
  if (d.cluster.quorate === false) out.push({ says: "The cluster has lost quorum", line: "The cluster has lost quorum" });
  const offline = d.nodes.filter((n) => n.online === false);
  if (offline.length === 1) out.push({ says: `Node ${offline[0].name} is offline`, line: cut(`${offline[0].name} is offline`) });
  else if (offline.length > 1)
    out.push({
      says: `${offline[0].name} and ${plural(offline.length - 1, "more node")} are offline`,
      line: `${offline.length} nodes are offline`,
    });
  const ha = d.haErrors;
  if (ha.length === 1) out.push({ says: `${guestName(ha[0])} is in HA's error state`, line: cut(`${ha[0].name}: HA error`) });
  else if (ha.length > 1) out.push({ says: `${ha.length} guests are in HA's error state`, line: `${ha.length} guests in HA error` });
  const failed = d.backups.filter((b) => b.outcome === "failed");
  if (failed.length === 1) {
    const b = failed[0];
    out.push({
      says: b.vmid === null ? `The last run of a backup job on ${b.node} failed` : `The last backup ${backupOf(b)} failed`,
      line: cut(b.vmid === null ? `Backup on ${b.node} failed` : `Backup of ${b.guest ?? b.vmid} failed`),
    });
  } else if (failed.length > 1) out.push({ says: `${failed.length} backups failed`, line: `${failed.length} backups failed` });
  const full = d.storages.filter(storageFull);
  if (full.length > 0) {
    const s = full[0];
    const pct = Math.round((s.usedRatio ?? 0) * 100);
    out.push({
      says: `Storage ${storageName(s)} is ${pct}% full${full.length > 1 ? `, and ${plural(full.length - 1, "more storage")} over ${PROXMOX_FULL * 100}%` : ""}`,
      line: full.length > 1 ? `${full.length} storages are nearly full` : cut(`${s.name} is ${pct}% full`),
    });
  }
  return out;
}

// The problems as one sentence, for the deck's list and the Overview.
export function proxmoxTrouble(d: Health): string | undefined {
  const parts = proxmoxProblemList(d).map((p) => p.says);
  return parts.length ? parts.map((x, i) => (i ? lower(x) : x)).join(", and ") : undefined;
}

// The cluster's CPU and memory in use, as shares, across the nodes online
// that report them: each node's CPU weighted by its CPUs.
export function clusterUse(nodes: Health["nodes"]): { cpu: number | null; mem: number | null; memUsed: number | null; memTotal: number | null; cpus: number | null } {
  const up = nodes.filter((n) => n.online !== false);
  const cpus = up.filter((n) => n.cpu !== null && n.cpus);
  const cpuTotal = cpus.reduce((s, n) => s + (n.cpus ?? 0), 0);
  const mems = up.filter((n) => n.mem !== null && n.maxmem);
  const memTotal = mems.reduce((s, n) => s + (n.maxmem ?? 0), 0);
  const memUsed = mems.reduce((s, n) => s + (n.mem ?? 0), 0);
  return {
    cpu: cpuTotal > 0 ? cpus.reduce((s, n) => s + (n.cpu ?? 0) * (n.cpus ?? 0), 0) / cpuTotal : null,
    cpus: cpuTotal > 0 ? cpuTotal : null,
    mem: memTotal > 0 ? Math.min(1, memUsed / memTotal) : null,
    memUsed: memTotal > 0 ? memUsed : null,
    memTotal: memTotal > 0 ? memTotal : null,
  };
}
