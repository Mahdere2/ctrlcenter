// Typed client for Unraid's own API (#1133): GraphQL at /graphql, built into
// Unraid 7.2 and later and added to 7.0 and 7.1 by the Unraid Connect
// plugin, with an API key in the x-api-key header. Server-side only: calls
// happen inside admin-gated routes via the monitor cache, and the key never
// reaches the browser.
//
// The card answers "is my array healthy": whether it's started, its space,
// each disk's status, temperature and errors, the parity check, the
// containers and the unread notifications Unraid raised. The page adds the
// VMs and the system. Every document sent is in ./unraid-queries.ts, which
// scripts/check-unraid-schema.mjs checks against Unraid's published schema:
// Unraid itself can't run where CtrlCenter is built.
//
// Each read is its own request, so the VMs being off, Docker being stopped
// or a key that can't read one part leaves the rest. Unraid answers a field
// it can't give (a spun-down disk's temperature) with an error beside the
// data, and the data is read all the same.

import {
  SERVICE_MAX_BYTES,
  SERVICE_TIMEOUT_MS,
  ServiceError,
  insecureHttpsRequest,
  runProbe,
  serviceBase,
  serviceRequest,
  throwForStatus,
  type ProbeResult,
} from "./http";
import { containerHealth, type ContainerHealth } from "./portainer";
import { UNRAID_DOCUMENTS, UNRAID_NOTICE_LIMIT, type UnraidDocument } from "./unraid-queries";
import { diskState } from "./unraid-health";
import { log, hostOf } from "../log";

export type UnraidConfig = { url: string; apiKey: string; allowInsecureTls?: boolean };

// --- What the card and the page read ---

// The array: Unraid's state for it (STARTED, STOPPED, or why it can't start,
// such as TOO_MANY_MISSING_DISKS) and the data disks' space, in bytes. The
// space is null while the array is stopped, when there's none to count.
export type UnraidArray = {
  state: string;
  started: boolean;
  size: number | null;
  used: number | null;
  free: number | null;
  // Fraction used, 0..1.
  usedRatio: number | null;
};

export type UnraidDiskKind = "parity" | "data" | "cache";

// One disk of the array or a pool. `name` is Unraid's ("disk1", "parity2",
// "cache"), `label` as its own pages write it ("Disk 1", "Parity 2"). Sizes
// in bytes; the file system's are null for a parity disk, which has none,
// and for a pool's other devices, whose pool the first one reports.
export type UnraidDisk = {
  id: string;
  name: string;
  label: string;
  kind: UnraidDiskKind;
  device: string;
  // DISK_OK, DISK_DSBL, … verbatim, and what's wrong in words: null when
  // nothing is.
  status: string;
  problem: string | null;
  // Unrecoverable read and write errors since the array started.
  errors: number;
  // Degrees Celsius; null while it's spun down or not reported.
  temperature: number | null;
  spunDown: boolean;
  ssd: boolean;
  size: number | null;
  fsSize: number | null;
  fsUsed: number | null;
  fsFree: number | null;
  fsType: string;
};

// The parity check, or what Unraid runs in its place: a parity sync
// building parity, a disk rebuild or a clear (`operation`, said only while
// one runs). `errors` is what the running or last one found, null when it
// couldn't be read.
export type UnraidParity = {
  status: string;
  running: boolean;
  paused: boolean;
  operation: "check" | "sync" | "rebuild" | "clear";
  // Percent, 0..100, while one runs or is paused.
  progress: number | null;
  errors: number | null;
  // When the running or last one started, and how long it ran (seconds).
  startedAt: number | null;
  duration: number | null;
  // MB/s.
  speed: number | null;
};

// One Docker container. `state` is running, paused or exited; `status` is
// Docker's line ("Up 3 days (healthy)", "Exited (137) 2 days ago"), which
// `health` and `exitCode` are read from, as Docker's own are (#650).
export type UnraidContainer = {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  autoStart: boolean;
  updateAvailable: boolean;
  health: ContainerHealth;
  exitCode?: number;
};
export type UnraidContainerTotals = { running: number; paused: number; stopped: number; unhealthy: number; total: number };

// An unread notification at warning or alert. `message` is its subject
// without Unraid's "Alert [TOWER] - " in front.
export type UnraidNotice = {
  id: string;
  level: "alert" | "warning";
  title: string;
  message: string;
  description: string;
  at: number | null;
};
export type UnraidNotifications = {
  unread: { alert: number; warning: number; info: number; total: number };
  // The unread alerts and warnings among the latest unread, alerts first.
  notices: UnraidNotice[];
  // Whether those are all of them: past the latest UNRAID_NOTICE_LIMIT
  // unread, the overview still counts them, but they aren't listed.
  complete: boolean;
};

export type UnraidSnapshot = {
  array: UnraidArray;
  disks: UnraidDisk[];
  parity: UnraidParity;
  containers: UnraidContainer[];
  containerTotals: UnraidContainerTotals;
  notifications: UnraidNotifications;
  // What couldn't be read this time and came back empty, so an empty list
  // there isn't news: Docker stopped, or a part the key can't read.
  unread?: ("containers" | "notifications" | "parity")[];
};

export type UnraidVm = { id: string; name: string; state: string; running: boolean };
export type UnraidSystem = {
  hostname: string;
  version: string;
  bootedAt: number | null;
  cpu: string;
  cores: number | null;
  threads: number | null;
  // Percent, 0..100.
  cpuLoad: number | null;
  memory: number | null;
  memoryUsed: number | null;
};
export type UnraidDetail = UnraidSnapshot & {
  // Null when they couldn't be read: the VM Manager off, or the key.
  vms: UnraidVm[] | null;
  system: UnraidSystem | null;
};

export const UNRAID_DISK_CAP = 64;
// As many as a Docker host's page lists (DOCKER_CONTAINER_CAP); the totals
// count them all.
export const UNRAID_CONTAINER_CAP = 500;
export const UNRAID_VM_CAP = 60;

// --- Talking to it ---

// What Unraid says to a wrong key, to no API at the address, and to an
// address whose answer isn't its API (a sign-in page).
export const INVALID_KEY = "Invalid API key";
export const NO_API =
  "No Unraid API at this address. It's built into Unraid 7.2 and later; on 7.0 and 7.1, install the Unraid Connect plugin";
export const NOT_API = "This address answers with a page, not Unraid's API: check it, and that it's Unraid 7.2 or later";
// A redirect that turned the POST into a GET (an http address Unraid sends
// to https), which reaches the API with no query in it.
export const REDIRECTED = "Unraid redirected the request: use its https address";

// What each document reads or does, for a key that may not.
const PART: Record<UnraidDocument, string> = {
  array: "read the array",
  parity: "read the parity check",
  docker: "read Docker's containers",
  notifications: "read the notifications",
  vms: "read the VMs",
  system: "read the system's details",
  startContainer: "start containers",
  stopContainer: "stop containers",
  restartContainer: "restart containers",
};

// What a key without it needs, for each kind of document.
const GIVE = {
  read: "in Unraid, give it the Viewer role",
  write: "in Unraid, give it Docker's update permission, or the Admin role",
};
const WRITES = new Set<UnraidDocument>(["startContainer", "stopContainer", "restartContainer"]);

// A document this Unraid's API doesn't know, which an older one may not.
export class UnraidLacks extends ServiceError {}

type GraphqlError = { message?: unknown; extensions?: { code?: unknown } | null };

function refusal(e: GraphqlError, doc: UnraidDocument, base: string): ServiceError {
  const message = typeof e.message === "string" ? e.message.trim() : "";
  const code = typeof e.extensions?.code === "string" ? e.extensions.code : "";
  if (code === "UNAUTHENTICATED" || /api key|unauthori[sz]ed|not authenticated|user not found/i.test(message)) {
    return new ServiceError(INVALID_KEY);
  }
  if (code === "FORBIDDEN" || /forbidden/i.test(message)) {
    return new ServiceError(`The API key can't ${PART[doc]}: ${WRITES.has(doc) ? GIVE.write : GIVE.read}`);
  }
  if (code === "GRAPHQL_VALIDATION_FAILED" || /^Cannot query field|^Unknown (argument|type)/.test(message)) {
    log.warn("unraid api lacks a field", { host: hostOf(base), document: doc, reason: message.slice(0, 200) });
    return new UnraidLacks("This Unraid's API is older than CtrlCenter reads: update Unraid, or the Unraid Connect plugin");
  }
  if (/non-empty `?query/i.test(message)) return new ServiceError(REDIRECTED);
  return new ServiceError(message ? `Unraid said: ${message.slice(0, 200)}` : "Unraid answered with an error");
}

// POST one document. The data comes back even beside errors, unless one of
// what it asked for at the top is missing for them.
async function graphql<T extends Record<string, unknown>>(
  cfg: UnraidConfig,
  doc: UnraidDocument,
  variables: Record<string, unknown> = {},
  timeoutMs = SERVICE_TIMEOUT_MS
): Promise<T> {
  const base = serviceBase(cfg.url);
  const url = `${base}/graphql`;
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", "x-api-key": cfg.apiKey },
    body: JSON.stringify({ query: UNRAID_DOCUMENTS[doc], variables }),
  };
  const { status, ok, text } =
    cfg.allowInsecureTls && base.startsWith("https:")
      ? await insecureHttpsRequest(url, init, SERVICE_MAX_BYTES, timeoutMs)
      : await serviceRequest(url, init, SERVICE_MAX_BYTES, timeoutMs).then(({ res, text }) => ({ status: res.status, ok: res.ok, text }));
  type Body = { data?: unknown; errors?: unknown };
  let body: Body | null = null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed as Body;
  } catch {
    // Not JSON: said below.
  }
  const errors = (Array.isArray(body?.errors) ? (body.errors as unknown[]) : []).filter((e): e is GraphqlError => !!e && typeof e === "object");
  // A refusal says why where it can: a key that lacks a permission is told
  // which, rather than that it's wrong.
  if (status === 401 || status === 403) throw errors.length > 0 ? refusal(errors[0], doc, base) : new ServiceError(INVALID_KEY);
  if (status === 404) throw new ServiceError(NO_API);
  if (!body) {
    throwForStatus({ status, ok });
    throw new ServiceError(NOT_API);
  }
  const data = body.data && typeof body.data === "object" && !Array.isArray(body.data) ? (body.data as T) : null;
  // An action's any error is its failure: none of it is optional.
  const failed = errors.length > 0 && (WRITES.has(doc) || Object.values(data ?? {}).some((v) => v === null));
  if (data && !failed) return data;
  if (errors.length > 0) throw refusal(errors[0], doc, base);
  throwForStatus({ status, ok });
  throw new ServiceError(NOT_API);
}

// --- Reading what it says ---

const text = (v: unknown, max = 120): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
// A number Unraid sends as one, or as a string (its BigInts and capacities).
const num = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
};
// The units, as Unraid's API source has them (its state parser,
// api/src/store/state-parsers/slots.ts): a disk's `size` is passed on as
// emhttp writes it in disks.ini, in 1024-byte blocks (an 18 TB drive's
// 17578328012 is 18.0 × 10¹² bytes that way), while the file system's
// fsSize, fsUsed and fsFree are converted from those blocks to thousands
// of bytes before they're sent, as is the array's capacity, their sum.
// The schema's descriptions call both "KB". Each is made bytes here, so
// a pool's size under Disks and its space under Array agree.
const KB = 1000;
const KIB = 1024;
const bytesOf = (v: unknown, unit: number): number | null => {
  const n = num(v);
  return n !== null && n >= 0 ? n * unit : null;
};
const timeOf = (v: unknown): number | null => {
  const at = typeof v === "string" && v ? Date.parse(v) : NaN;
  return Number.isFinite(at) ? at : null;
};

// "disk1" → "Disk 1", "parity2" → "Parity 2", "cache" → "Cache".
export function diskLabel(name: string): string {
  const m = /^(.*?[^\d])(\d+)$/.exec(name);
  const word = m ? m[1] : name;
  const cap = word.charAt(0).toUpperCase() + word.slice(1);
  return m ? `${cap} ${m[2]}` : cap;
}

type RawDisk = Record<string, unknown>;

// An empty slot: one Unraid keeps for a disk not assigned, such as a
// second parity disk never added (DISK_NP_DSBL there). Its API leaves out a
// slot with no device already; this keeps it so. A data or cache disk's
// DISK_NP_DSBL is a disabled disk since pulled, its contents emulated: the
// worst a disk can be, and kept.
const emptySlot = (d: RawDisk, status: string, kind: UnraidDiskKind) =>
  !text(d.device, 40) && (status === "DISK_NP" || (status === "DISK_NP_DSBL" && kind === "parity"));

function mapDisk(d: RawDisk, kind: UnraidDiskKind): UnraidDisk | null {
  const name = text(d.name, 40);
  const status = text(d.status, 40) || "UNKNOWN";
  if (!name || emptySlot(d, status, kind)) return null;
  const temp = num(d.temp);
  return {
    id: text(d.id, 300) || name,
    name,
    label: diskLabel(name),
    kind,
    device: text(d.device, 40),
    status,
    // What's wrong in words, without what's under way; the health module
    // says it with that.
    problem: diskState({ status, kind })?.says ?? null,
    errors: Math.max(0, Math.round(num(d.numErrors) ?? 0)),
    temperature: temp !== null && temp > 0 && temp < 120 ? Math.round(temp) : null,
    spunDown: d.isSpinning === false,
    ssd: d.rotational === false,
    size: bytesOf(d.size, KIB),
    fsSize: bytesOf(d.fsSize, KB),
    fsUsed: bytesOf(d.fsUsed, KB),
    fsFree: bytesOf(d.fsFree, KB),
    fsType: text(d.fsType, 20),
  };
}

// Exported for the unit tests: the array query's answer, as the array, its
// disks and the parity check (without what it found: see mapUnraidParity).
export function mapUnraidArray(raw: unknown): { array: UnraidArray; disks: UnraidDisk[]; parity: UnraidParity } {
  const a = (raw && typeof raw === "object" ? (raw as { array?: unknown }).array : null) as Record<string, unknown> | null;
  if (!a || typeof a !== "object") throw new ServiceError(NOT_API);
  const state = text(a.state, 40) || "UNKNOWN";
  const kb = ((a.capacity as Record<string, unknown> | null)?.kilobytes ?? null) as Record<string, unknown> | null;
  const size = bytesOf(kb?.total, KB);
  const used = bytesOf(kb?.used, KB);
  const free = bytesOf(kb?.free, KB);
  const known = size !== null && size > 0;
  const list = (v: unknown, kind: UnraidDiskKind) =>
    (Array.isArray(v) ? (v as RawDisk[]) : []).flatMap((d) => (d && typeof d === "object" ? [mapDisk(d, kind)].filter((x): x is UnraidDisk => x !== null) : []));
  const disks = [...list(a.parities, "parity"), ...list(a.disks, "data"), ...list(a.caches, "cache")].slice(0, UNRAID_DISK_CAP);
  const p = (a.parityCheckStatus ?? {}) as Record<string, unknown>;
  const pStatus = text(p.status, 20) || "NEVER_RUN";
  const running = pStatus === "RUNNING";
  const paused = pStatus === "PAUSED";
  const progress = num(p.progress);
  const speed = num(p.speed);
  const pErrors = num(p.errors);
  return {
    array: {
      state,
      started: state === "STARTED",
      size: known ? size : null,
      used: known ? used : null,
      free: known ? free : null,
      usedRatio: known && used !== null ? Math.min(1, Math.max(0, used / size)) : null,
    },
    disks,
    parity: {
      status: pStatus,
      running,
      paused,
      operation: "check",
      progress: (running || paused) && progress !== null ? Math.min(100, Math.max(0, Math.round(progress))) : null,
      // The schema has a field for what it found, which Unraid's API
      // leaves empty today; where one fills it, it's taken. Else Unraid's
      // own variables say (mapUnraidParity).
      errors: pErrors !== null && pErrors >= 0 ? Math.round(pErrors) : null,
      startedAt: timeOf(p.date),
      duration: num(p.duration),
      speed: running && speed !== null && speed > 0 ? speed : null,
    },
  };
}

// Exported for the unit tests: what the parity check found, and what's
// running, from Unraid's own variables. The operation only means something
// while one runs: idle, Unraid keeps the one it would start next.
export function mapUnraidParity(parity: UnraidParity, raw: unknown): UnraidParity {
  const vars = (raw && typeof raw === "object" ? (raw as { vars?: unknown }).vars : null) as Record<string, unknown> | null;
  const errors = num(vars?.sbSyncErrs);
  const action = text(vars?.mdResyncAction, 40).toLowerCase();
  const operation: UnraidParity["operation"] = !(parity.running || parity.paused)
    ? "check"
    : /^recon\s+d/.test(action)
      ? "rebuild"
      : /^recon\b/.test(action)
        ? "sync"
        : /^clear\b/.test(action)
          ? "clear"
          : "check";
  return { ...parity, operation, errors: parity.errors ?? (errors !== null && errors >= 0 ? Math.round(errors) : null) };
}

// Exported for the unit tests: the containers by name, counted: running,
// paused and stopped (exited).
export function mapUnraidContainers(raw: unknown): { containers: UnraidContainer[]; containerTotals: UnraidContainerTotals } {
  const d = (raw && typeof raw === "object" ? (raw as { docker?: unknown }).docker : null) as { containers?: unknown } | null;
  const list = Array.isArray(d?.containers) ? (d.containers as Record<string, unknown>[]) : [];
  const all = list
    .filter((c) => c && typeof c === "object")
    .map((c): UnraidContainer => {
      const state = text(c.state, 20).toLowerCase() || "unknown";
      const status = text(c.status, 120);
      const names = Array.isArray(c.names) ? c.names : [];
      return {
        id: text(c.id, 200),
        // Docker names come as ["/name"].
        name: text(names[0], 160).replace(/^\//, "") || "(unnamed)",
        image: text(c.image, 160),
        state,
        status,
        autoStart: c.autoStart === true,
        updateAvailable: c.isUpdateAvailable === true,
        ...containerHealth(state, status),
      };
    });
  const containerTotals = all.reduce(
    (t, c) => ({
      running: t.running + (c.state === "running" ? 1 : 0),
      paused: t.paused + (c.state === "paused" ? 1 : 0),
      stopped: t.stopped + (c.state === "exited" ? 1 : 0),
      unhealthy: t.unhealthy + (c.health === "unhealthy" ? 1 : 0),
      total: t.total + 1,
    }),
    { running: 0, paused: 0, stopped: 0, unhealthy: 0, total: 0 }
  );
  return { containers: all.sort((a, b) => a.name.localeCompare(b.name)).slice(0, UNRAID_CONTAINER_CAP), containerTotals };
}

// "Alert [TOWER] - Disk 4 has read errors" → "Disk 4 has read errors".
const withoutPrefix = (subject: string) => subject.replace(/^(alert|warning|notice)\s*\[[^\]]*\]\s*-\s*/i, "");

// Exported for the unit tests: the unread counts, and the alerts and
// warnings among the latest unread, alerts first, each newest first.
export function mapUnraidNotifications(raw: unknown): UnraidNotifications {
  const n = (raw && typeof raw === "object" ? (raw as { notifications?: unknown }).notifications : null) as Record<string, unknown> | null;
  const u = ((n?.overview as Record<string, unknown> | null)?.unread ?? {}) as Record<string, unknown>;
  const count = (v: unknown) => Math.max(0, Math.round(num(v) ?? 0));
  const unread = { alert: count(u.alert), warning: count(u.warning), info: count(u.info), total: count(u.total) };
  const listed = Array.isArray(n?.list) ? (n.list as Record<string, unknown>[]) : [];
  const notices = listed
    .filter((x) => x && typeof x === "object" && (x.importance === "ALERT" || x.importance === "WARNING"))
    .map((x): UnraidNotice => {
      const title = text(x.title, 120);
      const subject = withoutPrefix(text(x.subject, 300));
      return {
        id: text(x.id, 300) || `${title}|${subject}`,
        level: x.importance === "ALERT" ? "alert" : "warning",
        title,
        message: subject || title || "A notification",
        description: text(x.description, 300),
        at: timeOf(x.timestamp),
      };
    })
    .sort((a, b) => (a.level === b.level ? (b.at ?? 0) - (a.at ?? 0) : a.level === "alert" ? -1 : 1));
  return {
    unread,
    notices,
    complete: notices.length >= unread.alert + unread.warning || listed.length >= unread.total,
  };
}

// Exported for the unit tests.
export function mapUnraidVms(raw: unknown): UnraidVm[] {
  const v = (raw && typeof raw === "object" ? (raw as { vms?: unknown }).vms : null) as { domains?: unknown } | null;
  const list = Array.isArray(v?.domains) ? (v.domains as Record<string, unknown>[]) : [];
  return list
    .filter((d) => d && typeof d === "object")
    .slice(0, UNRAID_VM_CAP)
    .map((d, i) => {
      const state = text(d.state, 20) || "NOSTATE";
      return { id: text(d.id, 200) || `vm-${i}`, name: text(d.name, 120) || "(unnamed)", state, running: state === "RUNNING" };
    })
    .sort((a, b) => Number(b.running) - Number(a.running) || a.name.localeCompare(b.name));
}

// Exported for the unit tests.
export function mapUnraidSystem(raw: unknown): UnraidSystem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { info?: Record<string, unknown>; metrics?: Record<string, unknown> };
  const os = (r.info?.os ?? {}) as Record<string, unknown>;
  const core = ((r.info?.versions as Record<string, unknown> | undefined)?.core ?? {}) as Record<string, unknown>;
  const cpu = (r.info?.cpu ?? {}) as Record<string, unknown>;
  const load = ((r.metrics?.cpu ?? {}) as Record<string, unknown>).percentTotal;
  const memory = (r.metrics?.memory ?? {}) as Record<string, unknown>;
  const positive = (v: unknown) => {
    const n = num(v);
    return n !== null && n > 0 ? n : null;
  };
  const percent = num(load);
  return {
    hostname: text(os.hostname, 80),
    version: text(core.unraid, 40),
    bootedAt: timeOf(os.uptime),
    cpu: text(cpu.brand, 80),
    cores: positive(cpu.cores),
    threads: positive(cpu.threads),
    cpuLoad: percent !== null && percent >= 0 ? Math.min(100, percent) : null,
    memory: positive(memory.total),
    memoryUsed: positive(memory.used),
  };
}

// --- The reads ---

// The card's read: the array must answer; the rest, each best effort.
async function readSnapshot(cfg: UnraidConfig): Promise<UnraidSnapshot> {
  const [arrayR, parityR, dockerR, noticesR] = await Promise.allSettled([
    graphql(cfg, "array"),
    graphql(cfg, "parity"),
    graphql(cfg, "docker"),
    graphql(cfg, "notifications", { limit: UNRAID_NOTICE_LIMIT }),
  ]);
  if (arrayR.status === "rejected") throw arrayR.reason;
  const { array, disks, parity } = mapUnraidArray(arrayR.value);
  const unread = [
    ...(dockerR.status === "rejected" ? (["containers"] as const) : []),
    ...(noticesR.status === "rejected" ? (["notifications"] as const) : []),
    ...(parityR.status === "rejected" ? (["parity"] as const) : []),
  ];
  const docker = dockerR.status === "fulfilled" ? mapUnraidContainers(dockerR.value) : mapUnraidContainers(null);
  return {
    array,
    disks,
    parity: parityR.status === "fulfilled" ? mapUnraidParity(parity, parityR.value) : parity,
    ...docker,
    notifications: noticesR.status === "fulfilled" ? mapUnraidNotifications(noticesR.value) : mapUnraidNotifications(null),
    ...(unread.length > 0 ? { unread } : {}),
  };
}

export function getUnraidSnapshot(cfg: UnraidConfig): Promise<UnraidSnapshot> {
  return readSnapshot(cfg);
}

// The containers alone: what the command palette offers to start, stop
// and restart.
export async function listUnraidContainers(cfg: UnraidConfig): Promise<UnraidContainer[]> {
  return mapUnraidContainers(await graphql(cfg, "docker")).containers;
}

// The page's read: the card's, and the VMs and the system, best effort.
export async function getUnraidDetail(cfg: UnraidConfig): Promise<UnraidDetail> {
  const [snapshot, vms, system] = await Promise.all([
    readSnapshot(cfg),
    graphql(cfg, "vms").then(mapUnraidVms, () => null),
    graphql(cfg, "system").then(mapUnraidSystem, () => null),
  ]);
  return { ...snapshot, vms, system };
}

// "6 data disks, 2 parity, 2 in pools": each count with its kind, as the
// card and the page give them.
export function diskCounts(disks: readonly Pick<UnraidDisk, "kind">[]): string {
  const of = (kind: UnraidDiskKind) => disks.filter((d) => d.kind === kind).length;
  const data = of("data");
  return [`${data} data disk${data === 1 ? "" : "s"}`, of("parity") ? `${of("parity")} parity` : "no parity", of("cache") ? `${of("cache")} in pools` : null]
    .filter(Boolean)
    .join(", ");
}

// "Test connection": the array is what everything else needs, so it's what
// the test reads; the system names what answered.
export async function probeUnraid(cfg: UnraidConfig): Promise<ProbeResult> {
  return runProbe("unraid", async () => {
    const [arrayRaw, system] = await Promise.all([graphql(cfg, "array"), graphql(cfg, "system").then(mapUnraidSystem, () => null)]);
    const { array, disks } = mapUnraidArray(arrayRaw);
    const version = system?.version ? ` ${system.version}` : "";
    const host = system?.hostname ? ` on ${system.hostname}` : "";
    return `Unraid${version}${host}: array ${array.started ? "started" : "not started"}, ${diskCounts(disks)}`;
  });
}

// --- Actions (behind the integration's allowActions and the admin's own
// second factor, lib/services/guard.ts) ---

// A container's id as Unraid gives it: its server's own id (a sha256), a
// colon, and Docker's; or Docker's alone, which Unraid takes too. Held to
// that shape by the action route (#379), though it travels as a GraphQL
// variable, never in a path.
export const UNRAID_CONTAINER_ID_PATTERN = /^(?:[0-9a-f]{64}:)?(?:[0-9a-f]{12}|[0-9a-f]{64})$/;

// Unraid gives a stopping container ten seconds before it kills it, then
// waits to see it stopped, and a restart waits up to ten more to see it
// running: an action is given longer than a read.
export const UNRAID_ACTION_TIMEOUT_MS = 30_000;

// Docker answers a container that's already the way it's asked to be with
// a 304, which Unraid passes on as an error: it's done all the same.
const ALREADY = /\b304\b|already (started|stopped)/i;

async function containerCommand(cfg: UnraidConfig, id: string, doc: "startContainer" | "stopContainer" | "restartContainer"): Promise<void> {
  try {
    await graphql(cfg, doc, { id }, UNRAID_ACTION_TIMEOUT_MS);
  } catch (e) {
    if (e instanceof ServiceError && ALREADY.test(e.message)) return;
    throw e;
  }
}

export const startUnraidContainer = (cfg: UnraidConfig, id: string) => containerCommand(cfg, id, "startContainer");
export const stopUnraidContainer = (cfg: UnraidConfig, id: string) => containerCommand(cfg, id, "stopContainer");

// Unraid's API has had a restart since 4.36; before it, as in Unraid 7.2.0,
// a restart is a stop and then a start.
export async function restartUnraidContainer(cfg: UnraidConfig, id: string): Promise<void> {
  try {
    await containerCommand(cfg, id, "restartContainer");
  } catch (e) {
    if (!(e instanceof UnraidLacks)) throw e;
    await stopUnraidContainer(cfg, id);
    await startUnraidContainer(cfg, id);
  }
}
