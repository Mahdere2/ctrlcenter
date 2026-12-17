// Every read the Proxmox VE client (#651) makes, in one place with nothing
// imported, so scripts/check-proxmox-schema.mjs can check each against
// Proxmox VE's published API schema (its API viewer's): the path, the
// parameters it's sent with, and every property of the answer the client
// reads. Only those names come from the schema, which is AGPL-3.0: it isn't
// copied here, and the check downloads it each time it runs.
//
// Every read is a GET under /api2/json, with an API token, and only reads:
// nothing here starts, stops or changes anything.

export type ProxmoxRead = {
  path: string;
  // The query parameters it's sent with ({node} is in the path).
  params: readonly string[];
  // The properties of each item (an array's) or of the object the client
  // reads.
  reads: readonly string[];
};

export const PROXMOX_READS = {
  // Quorum, the cluster's name, and whether corosync sees each node online.
  // Needs Sys.Audit on /.
  clusterStatus: {
    path: "/cluster/status",
    params: [],
    reads: ["type", "name", "quorate", "online", "local"],
  },
  // Each node: online or not, and its CPU, memory and uptime. Anyone may
  // list them; the figures need Sys.Audit on the node.
  nodes: {
    path: "/nodes",
    params: [],
    reads: ["node", "status", "cpu", "maxcpu", "mem", "maxmem", "uptime"],
  },
  // The VMs, the LXC containers and the storages, cluster-wide, in one
  // call: each only where the token may see it (VM.Audit, Datastore.Audit).
  resources: {
    path: "/cluster/resources",
    params: [],
    reads: [
      "type",
      "id",
      "node",
      "vmid",
      "name",
      "status",
      "template",
      "hastate",
      "cpu",
      "maxcpu",
      "mem",
      "maxmem",
      "uptime",
      "storage",
      "shared",
      "plugintype",
      "disk",
      "maxdisk",
    ],
  },
  // A node's finished backups (vzdump tasks) since a time: every task,
  // or only the token's own without Sys.Audit on the node.
  backups: {
    path: "/nodes/{node}/tasks",
    params: ["typefilter", "since", "limit"],
    reads: ["upid", "type", "id", "node", "status", "starttime", "endtime"],
  },
  // A node's tasks that ended in an error since a time, of any kind.
  failedTasks: {
    path: "/nodes/{node}/tasks",
    params: ["errors", "since", "limit"],
    reads: ["upid", "type", "id", "node", "status", "starttime", "endtime", "user"],
  },
  // The version of the node that answered, for Test connection.
  version: {
    path: "/version",
    params: [],
    reads: ["version", "release"],
  },
  // Each node's own version, for its page.
  nodeVersion: {
    path: "/nodes/{node}/version",
    params: [],
    reads: ["version", "release"],
  },
  // What the token may read at a path, to tell "none" from "can't see
  // them": a map of the path to a map of each privilege.
  permissions: {
    path: "/access/permissions",
    params: ["path"],
    reads: [],
  },
} as const satisfies Record<string, ProxmoxRead>;

export type ProxmoxReadName = keyof typeof PROXMOX_READS;

// The words the client takes from an enumeration, each checked against the
// schema's: a type of resource, of a cluster status entry, a node's status,
// and a guest's (which /cluster/resources gives without listing them, and
// the per-node lists of VMs and containers list).
export const PROXMOX_WORDS: readonly { path: string; property: string; values: readonly string[] }[] = [
  { path: "/cluster/resources", property: "type", values: ["node", "storage", "qemu", "lxc"] },
  { path: "/cluster/status", property: "type", values: ["cluster", "node"] },
  { path: "/nodes", property: "status", values: ["online", "offline"] },
  { path: "/nodes/{node}/qemu", property: "status", values: ["running", "stopped"] },
  { path: "/nodes/{node}/lxc", property: "status", values: ["running", "stopped"] },
];

// The oldest Proxmox VE the client reads is 8.0: the check reads the API
// schema its documentation package (pve-docs 8.0.1) shipped, as well as the
// latest. That schema doesn't yet document these, which Proxmox VE gives
// all the same: they're read where they're given, and their absence is
// handled (a template counted as a guest, a shared storage listed under
// each node).
export const PROXMOX_OLDEST_DOCS = "8.0.1";
export const PROXMOX_NEWER_THAN_OLDEST: readonly string[] = ["resources.template", "resources.shared"];
