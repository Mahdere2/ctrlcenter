"use client";

import { useState, type ReactNode } from "react";
import type { HaEntity, HaEntry, HaPart, HaRepair, HomeAssistantSnapshot } from "@/lib/services/homeassistant";
import { HA_BATTERY_LOW, counted, entryIssue, grouped, haProblemList } from "@/lib/services/homeassistant-health";
import { useNow } from "@/components/useNow";
import { Donut, Dot, EmptyRow, GlyphBubble, List, MoreButton, Notices, Pill, Row, Section, Stat, StatGrid, ago, useMounted, type ChartColor, type Tone } from "../kit";
import { HistoryCharts } from "../kit/timeline";

// Home Assistant's page (#651), on the page kit: what needs a look first
// (its repairs, the notifications it shows, the integrations that didn't
// set up), then its entities by domain and the ones not reporting, the
// updates waiting and the low batteries. Read-only: nothing here changes a
// thing in the home.

// "9h ago", kept on one line on a phone.
const NBSP = "\u00a0";
const since = (at: number, now: number) => ago(at, now).replace(" ", NBSP);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
// A domain as Home Assistant's own pages name it: "binary_sensor" is
// "Binary sensor".
const domainWords = (domain: string) => capital(domain.replace(/_/g, " "));

const SEVERITY: Record<HaRepair["severity"], { tone: Tone; label: string }> = {
  critical: { tone: "down", label: "Critical" },
  error: { tone: "down", label: "Error" },
  warning: { tone: "warn", label: "Warning" },
};

// The repairs and notifications listed: the rest are counted, and read in
// Home Assistant.
const SHOWN = 10;
// An integration that isn't as it should be: its chip, and what's said
// when Home Assistant gives no reason. One that couldn't be unloaded is
// still running, and not red.
const ENTRY: Record<HaEntry["state"], { tone: Tone; pill: string; otherwise: string }> = {
  failed: { tone: "down", pill: "Failed", otherwise: "Home Assistant gave up setting it up" },
  retrying: { tone: "warn", pill: "Retrying", otherwise: "Home Assistant keeps trying" },
  unloadFailed: { tone: "warn", pill: "Couldn't unload", otherwise: "Still running: restart Home Assistant to reload it" },
};

// A list's rows before "Show all": the entities not reporting, the
// integrations that didn't set up, the updates, the batteries.
const LIST_SHOWN = 12;
// The domains the donut names; the rest are "Other".
const DOMAINS_NAMED = 5;

// A list cut to its first few, with "Show all" for the rest it holds, and
// a line under it when Home Assistant had more (`total`) than CtrlCenter
// keeps.
function Shown<T>({ items, first, total, children }: { items: T[]; first: number; total: number; children: (item: T) => ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <List>{(all ? items : items.slice(0, first)).map(children)}</List>
      {items.length > first && <MoreButton expanded={all} total={items.length} onToggle={() => setAll((v) => !v)} />}
      {total > items.length && (
        <p className="border-t border-fg/[0.07] px-5 py-3 text-xs text-ink-50">
          The first {grouped(items.length)} of {grouped(total)}: the rest are in Home Assistant.
        </p>
      )}
    </>
  );
}

function EntityRow({ entity: e, now }: { entity: HaEntity; now: number | null }) {
  const out = e.state === "unavailable";
  return (
    <Row
      leading={<Dot tone={out ? "warn" : "muted"} />}
      primary={e.name}
      title={e.name}
      secondary={
        <>
          <span className="font-mono">{e.id}</span>
          {e.since !== null && now !== null ? ` · since ${since(e.since, now)}` : ""}
        </>
      }
      trailing={<Pill tone={out ? "warn" : "muted"}>{out ? "Unavailable" : "Unknown"}</Pill>}
    />
  );
}

export default function HomeAssistantDetail({ data: d }: { data: HomeAssistantSnapshot }) {
  const mounted = useMounted();
  const clockNow = useNow(60_000);
  const now = mounted ? clockNow : null;
  const unread = (part: HaPart) => d.unread?.includes(part) === true;
  const why = (part: HaPart) => d.unreadWhy?.[part] ?? "Home Assistant didn't answer for it this time";
  const problems = haProblemList(d);
  const repairs = d.repairCounts.red + d.repairCounts.amber;
  const firstRed = problems.find((p) => p.tone === "down")?.line ?? d.repairs.find((r) => r.severity !== "warning")?.title ?? null;
  const firstAmber = problems.find((p) => p.tone === "warn")?.line ?? null;
  const a = d.automations;
  const off = a.total - a.on - a.unavailable;
  const e = d.entities;
  // The entities not reporting: the unavailable first, each list by name.
  const quiet = [...d.unavailable, ...d.unknown];
  const quietCount = e.unavailable + e.unknown;
  const named = d.domains.slice(0, DOMAINS_NAMED);
  const others = d.domains.slice(DOMAINS_NAMED).reduce((sum, x) => sum + x.count, 0);
  const status = d.recoveryMode ? "Recovery mode" : d.state === "RUNNING" ? "Running" : capital(d.state.toLowerCase().replace(/_/g, " "));

  return (
    <div className="flex flex-col gap-6">
      <StatGrid six>
        <Stat
          label="Home Assistant"
          value={status}
          tone={d.recoveryMode ? "down" : undefined}
          hint={
            firstRed ? (
              // What needs fixing first, in the status colour.
              <span className="text-status-down">{firstRed}</span>
            ) : firstAmber ? (
              <span className="text-status-warning">{firstAmber}</span>
            ) : (
              [d.location || null, d.version ? `Version ${d.version}` : null].filter(Boolean).join(" · ")
            )
          }
        />
        <Stat
          label="Repairs"
          value={unread("repairs") ? "—" : repairs}
          tone={d.repairCounts.red > 0 ? "down" : d.repairCounts.amber > 0 ? "warn" : undefined}
          hint={
            unread("repairs")
              ? "Couldn't be read"
              : repairs === 0
                ? "None"
                : [d.repairCounts.red ? `${d.repairCounts.red} to fix` : null, d.repairCounts.amber ? `${d.repairCounts.amber} to look at` : null].filter(Boolean).join(" · ")
          }
        />
        <Stat
          label="Notifications"
          value={unread("notifications") ? "—" : d.notificationCount}
          tone={d.notificationCount > 0 ? "warn" : undefined}
          hint={unread("notifications") ? "Couldn't be read" : d.notificationCount > 0 ? "Dismiss them in Home Assistant" : "None"}
        />
        <Stat
          label="Entities"
          value={grouped(e.total)}
          tone={e.unavailable > 0 ? "warn" : undefined}
          hint={[e.unavailable > 0 ? `${grouped(e.unavailable)} unavailable` : "All available", e.unknown > 0 ? `${grouped(e.unknown)} unknown` : null].filter(Boolean).join(" · ")}
        />
        <Stat
          label="Automations"
          value={a.on}
          unit={a.total > 0 ? `of ${grouped(a.total)}` : undefined}
          tone={a.unavailable > 0 ? "warn" : undefined}
          hint={
            a.total === 0
              ? "None yet"
              : [a.unavailable > 0 ? `${grouped(a.unavailable)} unavailable` : null, off > 0 ? `${grouped(off)} off` : null].filter(Boolean).join(" · ") || "All on"
          }
        />
        <Stat
          label="Updates"
          value={d.updateCount}
          hint={d.updateCount > 0 ? (d.updates[0]?.name ?? "") + (d.updateCount > 1 ? ` and ${d.updateCount - 1} more` : "") : "None waiting"}
        />
      </StatGrid>

      <HistoryCharts
        charts={[
          {
            title: "Unavailable entities",
            metrics: [{ key: "unavailable", label: "Unavailable", color: "warn", now: e.unavailable }],
            format: (v) => grouped(Math.round(v)),
          },
        ]}
      />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Section
          title="Repairs"
          count={unread("repairs") ? undefined : repairs}
          description={repairs > 0 ? "Fix or ignore them on Home Assistant's Repairs page, under Settings." : undefined}
          flush
        >
          {unread("repairs") ? (
            <EmptyRow>{why("repairs")}.</EmptyRow>
          ) : d.repairs.length > 0 ? (
            <>
              <Notices
                items={d.repairs.slice(0, SHOWN).map((r) => ({
                  tone: SEVERITY[r.severity].tone,
                  label: SEVERITY[r.severity].label,
                  message: r.title,
                  detail:
                    [r.integration, r.at !== null && now !== null ? since(r.at, now) : null, r.breaksIn ? `breaks in ${r.breaksIn}` : null].filter(Boolean).join(" · ") ||
                    undefined,
                }))}
              />
              {repairs > Math.min(SHOWN, d.repairs.length) && (
                <p className="border-t border-fg/[0.07] px-5 py-3 text-xs text-ink-50">{grouped(repairs - Math.min(SHOWN, d.repairs.length))} more in Home Assistant.</p>
              )}
            </>
          ) : (
            <EmptyRow>No repairs.</EmptyRow>
          )}
        </Section>

        <Section
          title="Notifications"
          count={unread("notifications") ? undefined : d.notificationCount}
          description={d.notificationCount > 0 ? "The ones Home Assistant shows, newest first. Dismiss them there once they're dealt with." : undefined}
          flush
        >
          {unread("notifications") ? (
            <EmptyRow>{why("notifications")}.</EmptyRow>
          ) : d.notifications.length > 0 ? (
            <>
              <Notices
                items={d.notifications.slice(0, SHOWN).map((n) => ({
                  tone: "warn",
                  label: "Notification",
                  message: n.title,
                  detail: [n.at !== null && now !== null ? since(n.at, now) : null, n.message || null].filter(Boolean).join(" · ") || undefined,
                }))}
              />
              {d.notificationCount > Math.min(SHOWN, d.notifications.length) && (
                <p className="border-t border-fg/[0.07] px-5 py-3 text-xs text-ink-50">
                  {grouped(d.notificationCount - Math.min(SHOWN, d.notifications.length))} more in Home Assistant.
                </p>
              )}
            </>
          ) : (
            <EmptyRow>No notifications.</EmptyRow>
          )}
        </Section>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Section title="Entities" description={`${counted(d.domains.length, "domain")}, the largest first.`}>
          {e.total > 0 ? (
            <Donut
              label="Entities by domain"
              center={grouped(e.total)}
              caption={e.total === 1 ? "entity" : "entities"}
              parts={[
                ...named.map((x, i) => ({ label: domainWords(x.domain), value: x.count, color: (i + 1) as ChartColor, display: grouped(x.count) })),
                ...(others > 0 ? [{ label: "Other", value: others, color: "muted" as ChartColor, display: grouped(others) }] : []),
              ]}
            />
          ) : (
            <p className="py-6 text-center text-sm text-ink-50">No entities yet.</p>
          )}
        </Section>

        <Section
          title="Unavailable or unknown"
          count={quietCount}
          description={
            quietCount > 0
              ? "Unavailable is a device or service Home Assistant can't reach; unknown, one that hasn't reported a value."
              : undefined
          }
          flush
        >
          {quiet.length > 0 ? (
            <>
              <Shown items={quiet} first={LIST_SHOWN} total={quietCount}>
                {(x) => <EntityRow key={x.id} entity={x} now={now} />}
              </Shown>
            </>
          ) : (
            <EmptyRow>Every entity is reporting.</EmptyRow>
          )}
        </Section>
      </div>

      {/* Two columns, each as tall as it is: the integrations with the
          batteries under them, beside the updates. */}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <Section
            title="Integrations"
            count={unread("integrations") ? undefined : d.integrations.total}
            description={
              d.integrations.troubled.length > 0
                ? "The ones that didn't set up, or couldn't be unloaded, from Home Assistant's Devices & services page. One meant to be off can be disabled there."
                : undefined
            }
            flush
          >
            {unread("integrations") ? (
              <EmptyRow>{why("integrations")}.</EmptyRow>
            ) : d.integrations.troubled.length > 0 ? (
              <Shown items={d.integrations.troubled} first={LIST_SHOWN} total={d.integrations.failed + d.integrations.retrying + d.integrations.unloadFailed}>
                {(x) => (
                  <Row
                    key={x.id}
                    leading={<GlyphBubble name="box" tone={ENTRY[x.state].tone} />}
                    primary={x.name}
                    title={entryIssue(x)}
                    secondary={x.reason || ENTRY[x.state].otherwise}
                    trailing={<Pill tone={ENTRY[x.state].tone}>{ENTRY[x.state].pill}</Pill>}
                  />
                )}
              </Shown>
            ) : (
              <EmptyRow>{d.integrations.total > 0 ? `All ${counted(d.integrations.total, "integration")} set up.` : "No integrations yet."}</EmptyRow>
            )}
          </Section>

          <Section
            title="Low batteries"
            count={d.lowBatteries}
            description={d.lowBatteries > 0 ? `Below ${HA_BATTERY_LOW}%, the lowest first.` : undefined}
            flush
          >
            {d.batteries.length > 0 ? (
              <Shown items={d.batteries} first={LIST_SHOWN} total={d.lowBatteries}>
                {(b) => (
                  <Row
                    key={b.id}
                    leading={<Dot tone={b.level !== null && b.level >= 10 ? "warn" : "down"} />}
                    primary={b.name}
                    title={b.name}
                    secondary={<span className="font-mono">{b.id}</span>}
                    trailing={<Pill tone={b.level !== null && b.level >= 10 ? "warn" : "down"}>{b.level !== null ? `${b.level}%` : "Low"}</Pill>}
                  />
                )}
              </Shown>
            ) : (
              <EmptyRow>No battery is low.</EmptyRow>
            )}
          </Section>
        </div>

        <Section title="Updates" count={d.updateCount} flush>
          {d.updates.length > 0 ? (
            <Shown items={d.updates} first={LIST_SHOWN} total={d.updateCount}>
              {(u) => (
                <Row
                  key={u.id}
                  leading={<GlyphBubble name="download" tone="info" />}
                  primary={u.name}
                  title={u.name}
                  secondary={[u.installed ? `${u.installed} installed` : null, u.latest ? `${u.latest} available` : null].filter(Boolean).join(" · ")}
                  trailing={u.installing ? <Pill tone="info">Installing</Pill> : <Pill tone="info">Update</Pill>}
                />
              )}
            </Shown>
          ) : (
            <EmptyRow>No updates waiting.</EmptyRow>
          )}
        </Section>
      </div>
    </div>
  );
}
