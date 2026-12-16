"use client";

import type { UnraidContainer, UnraidDetail as UnraidDetailData, UnraidDisk, UnraidDiskKind, UnraidParity, UnraidVm } from "@/lib/services/unraid";
import { OPERATION_NAMES, arrayStateWords, diskIssue, parityIssue } from "@/lib/services/unraid-health";
import { formatBytes } from "@/lib/format";
import { useNow } from "@/components/useNow";
import { Button } from "@/components/admin/ui";
import { useConfirm } from "@/components/admin/Confirm";
import { BUSY, useMonitorAction } from "../actions";
import {
  Donut,
  Dot,
  EmptyRow,
  GlyphBubble,
  List,
  Notices,
  Pill,
  Row,
  Section,
  Stat,
  StatGrid,
  TurnOnActions,
  UsageBar,
  ago,
  useMounted,
  type ChartColor,
  type Tone,
} from "../kit";
import { HistoryCharts } from "../kit/timeline";
import { containerTone } from "./PortainerDetail";

// Unraid's page (#1133), on the page kit: the array and its space, the
// parity check, each disk with its status, temperature and errors, the
// Docker containers, the VMs, and the notifications Unraid raised that are
// still unread. With actions on, each container can be started, stopped or
// restarted (stop and restart confirmed), as a Docker host's can (#650).
// Nothing is done to the VMs or the array from here.

const count = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// How full, as a tone: past 90% it's urgent, past 80% it needs a look.
const fullness = (ratio: number): Tone | undefined => (ratio >= 0.9 ? "down" : ratio >= 0.8 ? "warn" : undefined);

// A disk's temperature against where it gets uncomfortable: hard drives
// warm past 45°C and run hot past 55°C, as Unraid warns by default;
// solid-state drives past 60 and 70.
function heat(d: UnraidDisk): { tone: Tone | undefined; ratio: number } {
  const t = d.temperature ?? 0;
  const [warn, hot, top] = d.ssd ? [60, 70, 85] : [45, 55, 65];
  return { tone: t >= hot ? "down" : t >= warn ? "warn" : undefined, ratio: Math.min(1, t / top) };
}

function uptimeLabel(secs: number): string {
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  return d > 0 ? `${d}d ${h}h` : `${h}h ${Math.floor((secs % 3600) / 60)}m`;
}

function durationLabel(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.round((secs % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

const VM_STATES: Record<string, { tone: Tone; label: string }> = {
  RUNNING: { tone: "up", label: "Running" },
  IDLE: { tone: "up", label: "Idle" },
  PAUSED: { tone: "warn", label: "Paused" },
  PMSUSPENDED: { tone: "warn", label: "Suspended" },
  SHUTDOWN: { tone: "muted", label: "Shutting down" },
  SHUTOFF: { tone: "muted", label: "Shut off" },
  CRASHED: { tone: "down", label: "Crashed" },
  NOSTATE: { tone: "muted", label: "No state" },
};
const vmState = (v: UnraidVm) => VM_STATES[v.state] ?? { tone: "muted" as Tone, label: capital(v.state.toLowerCase()) };

const KIND_HEADINGS: Record<UnraidDiskKind, string> = { parity: "Parity", data: "Data", cache: "Pools" };

// The parity check in words: what it's doing or last did, how it went.
function parityPill(p: UnraidParity): { tone: Tone; label: string } {
  if (p.running) return { tone: "info", label: "Running" };
  if (p.paused) return { tone: "warn", label: "Paused" };
  if (parityIssue(p)) return { tone: "down", label: p.errors ? plural(p.errors, "error") : "Failed" };
  if (p.status === "COMPLETED") return { tone: "up", label: "No errors" };
  if (p.status === "CANCELLED") return { tone: "muted", label: "Cancelled" };
  return { tone: "muted", label: "Never run" };
}

function DiskRow({ disk: d }: { disk: UnraidDisk }) {
  const h = heat(d);
  const issue = diskIssue(d);
  const usedRatio = d.fsSize && d.fsUsed !== null ? d.fsUsed / d.fsSize : null;
  const space =
    usedRatio !== null && d.fsSize
      ? `${Math.round(usedRatio * 100)}% used${d.fsFree !== null ? `, ${formatBytes(d.fsFree)} free` : ""}`
      : "";
  return (
    <Row
      leading={<GlyphBubble name="disk" tone={issue ? "down" : (h.tone ?? "muted")} />}
      primary={
        <>
          {d.label}
          {d.device && <span className="ml-2 font-mono text-[12px] text-ink-50">{d.device}</span>}
        </>
      }
      title={d.label}
      secondary={[d.size !== null ? formatBytes(d.size) : "", d.ssd ? "SSD" : "HDD", d.fsType, space].filter(Boolean).join(" · ")}
      trailing={
        <>
          {d.problem ? (
            <Pill tone="down">{capital(d.problem)}</Pill>
          ) : d.errors > 0 ? (
            <Pill tone="down">{plural(d.errors, "error")}</Pill>
          ) : null}
          {d.temperature !== null ? (
            <Pill tone={h.tone ?? "muted"}>{d.temperature}°C</Pill>
          ) : d.spunDown ? (
            <Pill tone="muted">Spun down</Pill>
          ) : null}
        </>
      }
      below={usedRatio !== null ? <UsageBar ratio={usedRatio} tone={fullness(usedRatio)} className="h-1" /> : undefined}
    />
  );
}

type ContainerAction = "start" | "stop" | "restart";

function ContainerRow({
  container: c,
  actionsAllowed,
  busy,
  error,
  onAction,
}: {
  container: UnraidContainer;
  actionsAllowed: boolean;
  busy: boolean;
  error: string | null;
  onAction: (action: ContainerAction, c: UnraidContainer) => void;
}) {
  const tone: Tone = c.health === "unhealthy" ? "down" : containerTone(c.state);
  const running = c.state === "running";
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3">
      <Dot tone={tone} />
      {/* Wide enough for a name and its status on a phone: the buttons wrap
          under it there. */}
      <div className="min-w-[13rem] flex-1">
        <p className="truncate text-sm text-ink-85" title={c.name}>
          {c.name}
        </p>
        <p className="truncate text-xs text-ink-50" title={c.image || undefined}>
          {c.status || c.state}
        </p>
      </div>
      {c.updateAvailable && <Pill tone="info">Update</Pill>}
      {actionsAllowed && c.id && (
        <span className="ml-auto flex shrink-0 gap-2">
          {running ? (
            <>
              <Button aria-label={`Restart ${c.name}`} variant="ghost" size="sm" className={BUSY} aria-disabled={busy || undefined} onClick={() => onAction("restart", c)}>
                Restart
              </Button>
              <Button aria-label={`Stop ${c.name}`} variant="danger" size="sm" className={BUSY} aria-disabled={busy || undefined} onClick={() => onAction("stop", c)}>
                Stop
              </Button>
            </>
          ) : c.state === "exited" ? (
            <Button aria-label={`Start ${c.name}`} variant="ghost" size="sm" className={BUSY} aria-disabled={busy || undefined} onClick={() => onAction("start", c)}>
              Start
            </Button>
          ) : null}
        </span>
      )}
      {error && (
        <p role="alert" className="basis-full pl-5 text-xs text-status-down">
          {error}
        </p>
      )}
    </li>
  );
}

export default function UnraidDetail({
  data,
  actionsAllowed = false,
  onActed,
}: {
  data: UnraidDetailData;
  actionsAllowed?: boolean;
  onActed?: () => void;
}) {
  const confirm = useConfirm();
  const { busy, error, failed, run } = useMonitorAction(onActed);
  const onAction = async (action: ContainerAction, c: UnraidContainer) => {
    if (busy === c.id) return;
    if (action !== "start") {
      const verb = action === "stop" ? "Stop" : "Restart";
      const ok = await confirm({ title: `${verb} container`, message: `${verb} “${c.name}”?`, confirmLabel: verb, danger: action === "stop" });
      if (!ok) return;
    }
    await run(c.id, { service: "unraid", action, container: c.id }, `${action} ${c.name}`);
  };
  const mounted = useMounted();
  const clockNow = useNow(60_000);
  const now = mounted ? clockNow : null;
  const a = data.array;
  const p = data.parity;
  const sys = data.system;
  const n = data.notifications.unread;
  const t = data.containerTotals;
  const unread = (part: NonNullable<UnraidDetailData["unread"]>[number]) => data.unread?.includes(part) === true;
  const byKind = (kind: UnraidDiskKind) => data.disks.filter((d) => d.kind === kind);
  const dataDisks = byKind("data");
  const parities = byKind("parity");
  const pools = byKind("cache");
  // A pool's space, which its first device reports for all of them.
  const poolsWithSpace = pools.filter((d) => d.fsSize && d.fsUsed !== null);
  const troubled = data.disks.filter((d) => diskIssue(d) !== null).length;
  const hottest = data.disks.reduce<UnraidDisk | null>((top, d) => (d.temperature !== null && (top === null || d.temperature > (top.temperature ?? 0)) ? d : top), null);
  const updates = data.containers.filter((c) => c.updateAvailable).length;
  const pill = parityPill(p);
  const issue = parityIssue(p);
  const operation = OPERATION_NAMES[p.operation];
  // Space by data disk: the five fullest by name, the rest together, and
  // what's free across them all.
  const filled = dataDisks.filter((d) => d.fsUsed !== null && d.fsSize);
  const shown = [...filled].sort((x, y) => (y.fsUsed ?? 0) - (x.fsUsed ?? 0)).slice(0, 5);
  const others = filled.filter((d) => !shown.includes(d)).reduce((sum, d) => sum + (d.fsUsed ?? 0), 0);
  // Problem containers first, then by name.
  const containers = [...data.containers].sort((x, y) => Number(y.health === "unhealthy") - Number(x.health === "unhealthy"));
  const notices = data.notifications.notices;

  return (
    <div className="flex flex-col gap-6">
      <StatGrid six>
        <Stat
          label="Array"
          value={a.started ? "Started" : "Stopped"}
          tone={a.started ? undefined : "down"}
          hint={
            a.started
              ? `${plural(dataDisks.length, "data disk")} · ${parities.length} parity`
              : capital(arrayStateWords(a.state).replace(/^Stopped(: )?/, "")) || "Start it in Unraid"
          }
        />
        <Stat
          label="Free space"
          value={a.free !== null ? formatBytes(a.free) : "—"}
          hint={a.usedRatio !== null && a.size !== null ? `${Math.round(a.usedRatio * 100)}% used of ${formatBytes(a.size)}` : "Counted while the array is started"}
          visual={a.usedRatio !== null ? <UsageBar ratio={a.usedRatio} tone={fullness(a.usedRatio)} /> : undefined}
        />
        <Stat
          label={p.running || p.paused ? operation : "Parity"}
          value={p.running || p.paused ? `${p.progress ?? 0}%` : pill.label}
          tone={issue ? "down" : undefined}
          hint={
            p.running
              ? [p.speed !== null ? `${p.speed} MB/s` : null, p.errors ? plural(p.errors, "error") + " so far" : null].filter(Boolean).join(" · ") || "Running"
              : p.paused
                ? "Paused"
                : p.startedAt !== null && now !== null
                  ? `Last ${ago(p.startedAt, now)}${p.duration ? `, took ${durationLabel(p.duration)}` : ""}`
                  : undefined
          }
          visual={p.running || p.paused ? <UsageBar ratio={(p.progress ?? 0) / 100} tone="info" /> : undefined}
        />
        <Stat
          label="Containers"
          value={unread("containers") ? "—" : t.running}
          unit={unread("containers") ? undefined : `of ${t.total}`}
          tone={t.unhealthy > 0 ? "down" : undefined}
          hint={
            unread("containers")
              ? "Docker didn't answer"
              : [t.unhealthy ? `${t.unhealthy} unhealthy` : null, t.stopped ? `${t.stopped} stopped` : null, updates ? plural(updates, "update") : null]
                  .filter(Boolean)
                  .join(" · ") || "All running"
          }
        />
        <Stat
          label="Notifications"
          value={unread("notifications") ? "—" : n.alert + n.warning}
          tone={n.alert > 0 ? "down" : n.warning > 0 ? "warn" : undefined}
          hint={
            unread("notifications")
              ? "Couldn't be read"
              : n.alert + n.warning > 0
                ? [n.alert ? plural(n.alert, "alert") : null, n.warning ? plural(n.warning, "warning") : null].filter(Boolean).join(" · ") + " unread"
                : n.info > 0
                  ? `${n.info} unread, none a warning`
                  : "None unread"
          }
        />
        <Stat
          label="Uptime"
          value={sys?.bootedAt && now !== null ? uptimeLabel(Math.max(0, (now - sys.bootedAt) / 1000)) : "—"}
          hint={
            [sys?.version ? `Unraid ${sys.version}` : null, sys?.cpuLoad != null ? `CPU ${Math.round(sys.cpuLoad)}%` : null].filter(Boolean).join(" · ") ||
            undefined
          }
        />
      </StatGrid>

      <HistoryCharts
        charts={[
          {
            title: "Array used",
            metrics: [{ key: "used", label: "Used", color: 1 }],
            format: (r) => `${Math.round(r * 100)}%`,
          },
          {
            title: "Containers running",
            metrics: [{ key: "containers", label: "Running", color: 3, now: unread("containers") ? undefined : t.running }],
            format: count,
          },
        ]}
      />

      {n.alert + n.warning > 0 && (
        <Section
          title="Notifications"
          count={n.alert + n.warning}
          description={
            notices.length < n.alert + n.warning
              ? `${notices.length > 0 ? `The latest ${notices.length}: the` : "The"} rest are further back than CtrlCenter reads. See them in Unraid, and archive them once they're dealt with.`
              : "Unread, alerts first. Archive them in Unraid once they're dealt with."
          }
          flush
        >
          {notices.length > 0 ? (
            <Notices
              items={notices.map((x) => ({
                tone: x.level === "alert" ? "down" : "warn",
                label: x.level === "alert" ? "Alert" : "Warning",
                message: x.description ? `${x.message}: ${x.description}` : x.message,
              }))}
            />
          ) : (
            <EmptyRow>None among the latest unread.</EmptyRow>
          )}
        </Section>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Section
          title="Capacity"
          description={a.size !== null && a.used !== null ? `${formatBytes(a.used)} used of ${formatBytes(a.size)} across ${plural(filled.length, "data disk")}.` : undefined}
        >
          {a.size !== null && a.used !== null && a.usedRatio !== null ? (
            <Donut
              label="Space by disk"
              center={`${Math.round(a.usedRatio * 100)}%`}
              caption="used"
              parts={[
                ...shown.map((d, i) => ({
                  label: d.label,
                  value: d.fsUsed ?? 0,
                  color: (i + 1) as ChartColor,
                  display: formatBytes(d.fsUsed ?? 0),
                })),
                ...(others > 0 ? [{ label: "Other disks", value: others, color: "info" as ChartColor, display: formatBytes(others) }] : []),
                { label: "Free", value: Math.max(0, a.size - a.used), color: "muted" as ChartColor, display: formatBytes(Math.max(0, a.size - a.used)) },
              ]}
            />
          ) : (
            <p className="py-6 text-center text-sm text-ink-50">
              {a.started ? "Unraid didn't report the array's space." : "The array is stopped, so there's no space to count."}
            </p>
          )}
        </Section>

        <Section title="Array" flush>
          <List>
            <Row
              leading={<GlyphBubble name="server" tone={a.started ? "muted" : "down"} />}
              primary="Array"
              secondary={
                a.started
                  ? `${plural(dataDisks.length, "data disk")}, ${plural(parities.length, "parity disk")}${pools.length ? `, ${plural(pools.length, "pool device")}` : ""}`
                  : arrayStateWords(a.state)
              }
              trailing={<Pill tone={a.started ? "up" : "down"}>{a.started ? "Started" : "Stopped"}</Pill>}
            />
            <Row
              leading={<GlyphBubble name="pulse" tone={issue ? "down" : p.running ? "info" : "muted"} />}
              primary={p.running || p.paused ? operation : "Parity check"}
              secondary={
                p.running || p.paused
                  ? [`${p.progress ?? 0}% done`, p.speed !== null ? `${p.speed} MB/s` : null, p.startedAt !== null && now !== null ? `started ${ago(p.startedAt, now)}` : null, p.errors ? `${plural(p.errors, "error")} so far` : null]
                      .filter(Boolean)
                      .join(" · ")
                  : p.status === "NEVER_RUN"
                    ? "Never run on this array"
                    : [
                        p.startedAt !== null && now !== null ? `Last ${ago(p.startedAt, now)}` : null,
                        p.duration ? `took ${durationLabel(p.duration)}` : null,
                        issue ?? (p.errors === 0 ? "no errors" : null),
                      ]
                        .filter(Boolean)
                        .join(" · ")
              }
              trailing={<Pill tone={pill.tone}>{pill.label}</Pill>}
              below={p.running || p.paused ? <UsageBar ratio={(p.progress ?? 0) / 100} tone="info" /> : undefined}
            />
            {poolsWithSpace.map((d) => {
              const ratio = (d.fsUsed ?? 0) / (d.fsSize ?? 1);
              return (
                <Row
                  key={d.id}
                  leading={<GlyphBubble name="disk" tone="muted" />}
                  primary={`${d.label} pool`}
                  secondary={[`${Math.round(ratio * 100)}% used`, d.fsFree !== null ? `${formatBytes(d.fsFree)} free of ${formatBytes(d.fsSize ?? 0)}` : null, d.fsType]
                    .filter(Boolean)
                    .join(" · ")}
                  below={<UsageBar ratio={ratio} tone={fullness(ratio)} />}
                />
              );
            })}
            {hottest && (
              <Row
                leading={<GlyphBubble name="disk" tone={heat(hottest).tone ?? "muted"} />}
                primary="Hottest disk"
                secondary={`${hottest.label}${hottest.device ? ` (${hottest.device})` : ""}`}
                trailing={<Pill tone={heat(hottest).tone ?? "muted"}>{hottest.temperature}°C</Pill>}
              />
            )}
          </List>
        </Section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section
          title="Disks"
          count={data.disks.length}
          description={troubled > 0 ? `${plural(troubled, "disk")} with a problem.` : "Each as Unraid reports it."}
          flush
        >
          {data.disks.length > 0 ? (
            <div className="divide-y divide-fg/[0.07]">
              {(["parity", "data", "cache"] as const).map((kind) =>
                byKind(kind).length === 0 ? null : (
                  <div key={kind}>
                    <h3 className="bg-fg/[0.02] px-5 py-1.5 text-[11px] font-medium tracking-wide text-ink-50 uppercase">{KIND_HEADINGS[kind]}</h3>
                    <List>
                      {byKind(kind).map((d) => (
                        <DiskRow key={d.id} disk={d} />
                      ))}
                    </List>
                  </div>
                )
              )}
            </div>
          ) : (
            <EmptyRow>Unraid didn&apos;t report its disks.</EmptyRow>
          )}
        </Section>

        <div className="flex min-w-0 flex-col gap-6">
          <Section
            title="Containers"
            count={t.total}
            description={
              actionsAllowed ? (
                "Start, stop or restart a container."
              ) : (
                // The switch is in its settings, at Page and tile (#988).
                <TurnOnActions>to start, stop and restart containers.</TurnOnActions>
              )
            }
            flush
          >
            {unread("containers") ? (
              <EmptyRow>Unraid didn&apos;t list its containers: Docker may be off, or the API key can&apos;t read them.</EmptyRow>
            ) : containers.length > 0 ? (
              <>
                <ul className="divide-y divide-fg/[0.07]">
                  {containers.map((c) => (
                    <ContainerRow
                      key={c.id || c.name}
                      container={c}
                      actionsAllowed={actionsAllowed}
                      busy={busy === c.id}
                      error={failed === c.id ? error : null}
                      onAction={onAction}
                    />
                  ))}
                </ul>
                {t.total > containers.length && (
                  <p className="border-t border-fg/[0.07] px-5 py-3 text-xs text-ink-50">
                    The first {containers.length} of {t.total}, by name.
                  </p>
                )}
              </>
            ) : (
              <EmptyRow>No containers.</EmptyRow>
            )}
          </Section>

          <Section title="VMs" count={data.vms?.length} flush>
            {data.vms === null ? (
              <EmptyRow>Unraid didn&apos;t list its VMs: the VM Manager may be off, or the API key can&apos;t read them.</EmptyRow>
            ) : data.vms.length > 0 ? (
              <List>
                {data.vms.map((v) => {
                  const s = vmState(v);
                  return <Row key={v.id} leading={<Dot tone={s.tone} />} primary={v.name} title={v.name} trailing={<Pill tone={s.tone}>{s.label}</Pill>} />;
                })}
              </List>
            ) : (
              <EmptyRow>No VMs.</EmptyRow>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
