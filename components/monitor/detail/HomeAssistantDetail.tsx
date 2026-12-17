"use client";

import { Fragment, useState, type ReactNode } from "react";
import type { HaAutomation, HaEntity, HaEntry, HaPart, HaRepair, HomeAssistantSnapshot } from "@/lib/services/homeassistant";
import { HA_BATTERY_LOW, HELD_CARD, counted, entryIssue, grouped, haLead, haProblemList } from "@/lib/services/homeassistant-health";
import { useNow } from "@/components/useNow";
import { Dot, EmptyRow, GlyphBubble, List, MoreButton, Notices, Pill, Row, Section, Stat, StatGrid, UsageBar, ago, useMounted, type Tone } from "../kit";
import { HistoryCharts } from "../kit/timeline";

// Home Assistant's page (#651), on the page kit: what needs a look first
// (its problems in full, its repairs, the notifications it shows, the
// integrations that didn't set up), then its entities by domain and the
// ones not reporting, the automations off, the updates waiting and the low
// batteries. Read-only: nothing here changes a thing in the home. While
// Home Assistant starts, stops or recovers, nothing it says is taken as it
// stands, and the page says so.

// "9h ago", kept on one line on a phone.
const NBSP = "\u00a0";
const since = (at: number, now: number) => ago(at, now).replace(" ", NBSP);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
// A domain as Home Assistant's own pages name it: "binary_sensor" is
// "Binary sensor".
const domainWords = (domain: string) => capital(domain.replace(/_/g, " "));

// An entity's id, broken where it reads as words: after each "." and "_"
// ("binary_sensor.garden_leak_sensor"), never mid-word on a phone.
function Id({ id }: { id: string }) {
  const parts = id.split(/(?<=[._])/);
  return (
    <span className="font-mono">
      {parts.map((p, i) => (
        <Fragment key={i}>
          {p}
          {i < parts.length - 1 && <wbr />}
        </Fragment>
      ))}
    </span>
  );
}

const SEVERITY: Record<HaRepair["severity"], { tone: Tone; label: string }> = {
  critical: { tone: "down", label: "Critical" },
  error: { tone: "down", label: "Error" },
  warning: { tone: "warn", label: "Warning" },
};

// An integration that isn't as it should be: its chip, and what's said
// when Home Assistant gives no reason. One that couldn't be unloaded is
// still running, and not red.
const ENTRY: Record<HaEntry["state"], { tone: Tone; pill: string; otherwise: string }> = {
  failed: { tone: "down", pill: "Failed", otherwise: "Home Assistant gave up setting it up" },
  retrying: { tone: "warn", pill: "Retrying", otherwise: "Home Assistant keeps trying" },
  unloadFailed: { tone: "warn", pill: "Couldn't unload", otherwise: "Still running: restart Home Assistant to reload it" },
};

// A list's rows before "Show all".
const LIST_SHOWN = 10;

// Under a list Home Assistant had more of than CtrlCenter keeps: said
// plainly, and only where the rest are many enough to matter.
function Rest({ kept, total }: { kept: number; total: number }) {
  return total > kept ? (
    <p className="border-t border-fg/[0.07] px-5 py-3 text-xs text-ink-50">
      {grouped(kept)} of {grouped(total)} shown here. Home Assistant has the other {grouped(total - kept)}.
    </p>
  ) : null;
}

// A list cut to its first few, with "Show all" for the rest it holds, and a
// line under it when Home Assistant had more (`total`) than CtrlCenter
// keeps.
function Shown<T>({ items, total, children }: { items: T[]; total: number; children: (item: T) => ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <List>{(all ? items : items.slice(0, LIST_SHOWN)).map(children)}</List>
      {items.length > LIST_SHOWN && <MoreButton expanded={all} total={items.length} onToggle={() => setAll((v) => !v)} />}
      <Rest kept={items.length} total={total} />
    </>
  );
}

// Notices, a few at a time, with "Show all" for the rest: each wraps, so a
// long title or message is read whole.
function ShownNotices({ items, total }: { items: Parameters<typeof Notices>[0]["items"]; total: number }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <Notices items={all ? items : items.slice(0, LIST_SHOWN)} />
      {items.length > LIST_SHOWN && <MoreButton expanded={all} total={items.length} onToggle={() => setAll((v) => !v)} />}
      <Rest kept={items.length} total={total} />
    </>
  );
}

function EntityRow({ entity: e, now }: { entity: HaEntity; now: number | null }) {
  const out = e.state === "unavailable";
  return (
    <Row
      wrap
      leading={<Dot tone={out ? "warn" : "muted"} />}
      primary={e.name}
      secondary={
        <>
          <Id id={e.id} />
          {e.since !== null && now !== null ? ` · since ${since(e.since, now)}` : ""}
        </>
      }
      trailing={<Pill tone={out ? "warn" : "muted"}>{out ? "Unavailable" : "Unknown"}</Pill>}
    />
  );
}

function AutomationRow({ automation: a, now }: { automation: HaAutomation; now: number | null }) {
  const out = a.state === "unavailable";
  return (
    <Row
      wrap
      leading={<Dot tone={out ? "warn" : "muted"} />}
      primary={a.name}
      secondary={
        <>
          {out ? "Its configuration has an error: see its repair. " : ""}
          <Id id={a.id} />
          {a.since !== null && now !== null ? ` · since ${since(a.since, now)}` : ""}
        </>
      }
      trailing={<Pill tone={out ? "warn" : "muted"}>{out ? "Unavailable" : "Off"}</Pill>}
    />
  );
}

// `stale`: the last refresh failed, and this is the reading before it.
export default function HomeAssistantDetail({ data: d, stale = false }: { data: HomeAssistantSnapshot; stale?: boolean }) {
  const mounted = useMounted();
  const clockNow = useNow(60_000);
  const now = mounted ? clockNow : null;
  const unread = (part: HaPart) => d.unread?.includes(part) === true;
  const why = (part: HaPart) => d.unreadWhy?.[part] ?? "Home Assistant didn't answer for it this time";
  const problems = haProblemList(d);
  const repairs = d.repairCounts.red + d.repairCounts.amber;
  // What's wrong first, the worst first, in the status tile's words, as
  // the card says it: a critical repair, one at error, an integration that
  // didn't set up, then what's worth a look.
  const first = haLead(d)[0] ?? null;
  const a = d.automations;
  const off = a.total - a.on - a.unavailable;
  const e = d.entities;
  // The entities not reporting: the unavailable first, each list by name.
  const quiet = [...d.unavailable, ...d.unknown];
  const quietCount = e.unavailable + e.unknown;
  const troubledCount = d.integrations.failed + d.integrations.retrying + d.integrations.unloadFailed;
  const largest = d.domains[0]?.count ?? 0;
  // Not "Running" for what isn't current (#651's try-out): a refresh that
  // failed shows the last reading, and so does a restart.
  const status = stale ? "Not answering" : d.held ? capital(HELD_CARD[d.held].caption) : d.state === "RUNNING" ? "Running" : capital(d.state.toLowerCase().replace(/_/g, " "));
  const HELD_HINT = { starting: "Read once it's running", stopping: "Read once it's running again", recovery: "Its configuration didn't load", safe: "Its custom integrations are off" } as const;
  const lastRead = d.carriedFrom !== undefined && now !== null ? ` ${since(d.carriedFrom, now)}` : "";

  const statusTile = (
    <Stat
      label="Home Assistant"
      value={status}
      tone={d.recoveryMode ? "down" : undefined}
      hint={
        stale ? (
          "Showing its last reading"
        ) : d.held && d.carriedFrom !== undefined ? (
          `Its last reading${lastRead ? `,${lastRead}` : ""}`
        ) : d.held ? (
          HELD_HINT[d.held]
        ) : first ? (
          <span className={first.tone === "down" ? "text-status-down" : "text-status-warning"}>{first.line}</span>
        ) : (
          [d.location || null, d.version ? `Version ${d.version}` : null].filter(Boolean).join(" · ")
        )
      }
    />
  );

  // Starting, stopping, recovery or safe mode, with no last reading to
  // stand by: nothing to read as it stands, and nothing else on the page
  // would be true.
  if (d.held && d.carriedFrom === undefined) {
    return (
      <div className="flex flex-col gap-6">
        <StatGrid>{statusTile}</StatGrid>
        {problems.length > 0 && (
          <Section title="Problems" flush>
            <Notices items={problems.map((p) => ({ tone: p.tone, label: p.tone === "down" ? "Needs fixing" : "Worth a look", message: p.says }))} />
          </Section>
        )}
        <Section title="Not read for now" flush>
          <EmptyRow>
            {why("entities")}. Its repairs, notifications, integrations and entities, and their alerts, wait until it&apos;s running normally again.
          </EmptyRow>
        </Section>
        <HistoryCharts
          charts={[{ title: "Unavailable entities", metrics: [{ key: "unavailable", label: "Unavailable", color: "warn" }], format: (v) => grouped(Math.round(v)) }]}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <StatGrid six>
        {statusTile}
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
        {/* Neutral: an entity unavailable is counted, not a problem (the Help). */}
        <Stat
          label="Entities"
          value={grouped(e.total)}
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

      {d.held && (
        // Restarting: its last reading as itself, said as that.
        <p role="status" className="rounded-xl border border-status-warning/30 bg-status-warning/10 px-4 py-3 text-sm text-ink-85">
          {d.held === "starting" ? "Home Assistant is starting" : "Home Assistant is stopping"}: what follows is its last reading
          {lastRead ? `,${lastRead}` : ""}. It&apos;s read again, and its alerts with it, once it&apos;s running.
        </p>
      )}

      {problems.length > 0 && (
        // Each problem in full, where the tile above has room for the first
        // in a line: a second one said nowhere else. Badged as each is.
        <Section title="Problems" count={problems.length} flush>
          <Notices items={problems.map((p) => ({ tone: p.tone, label: p.tone === "down" ? "Needs fixing" : "Worth a look", message: p.says }))} />
        </Section>
      )}

      <HistoryCharts
        charts={[
          {
            title: "Unavailable entities",
            metrics: [{ key: "unavailable", label: "Unavailable", color: "warn", now: e.unavailable }],
            format: (v) => grouped(Math.round(v)),
          },
        ]}
      />

      {/* Each column as tall as it is, as Unraid's page's are: a short card
          stretched to its neighbour's height left a screenful of nothing. */}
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
            <ShownNotices
              total={repairs}
              items={d.repairs.map((r) => ({
                tone: SEVERITY[r.severity].tone,
                label: SEVERITY[r.severity].label,
                message: r.title,
                detail:
                  [r.integration, r.at !== null && now !== null ? since(r.at, now) : null, r.breaksIn ? `breaks in ${r.breaksIn}` : null].filter(Boolean).join(" · ") ||
                  undefined,
              }))}
            />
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
            <ShownNotices
              total={d.notificationCount}
              items={d.notifications.map((n) => ({
                tone: "warn",
                label: "Notification",
                message: n.title,
                detail: [n.at !== null && now !== null ? since(n.at, now) : null, n.message || null].filter(Boolean).join(" · ") || undefined,
              }))}
            />
          ) : (
            <EmptyRow>No notifications.</EmptyRow>
          )}
        </Section>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Section
          title="Unavailable or unknown"
          count={quietCount}
          description={
            quietCount > 0
              ? "Unavailable is a device or service Home Assistant can't reach; unknown, one that hasn't reported a value yet, such as a backup never run."
              : undefined
          }
          flush
        >
          {quiet.length > 0 ? (
            <Shown items={quiet} total={quietCount}>
              {(x) => <EntityRow key={x.id} entity={x} now={now} />}
            </Shown>
          ) : (
            <EmptyRow>Every entity is reporting.</EmptyRow>
          )}
        </Section>

        {/* No badge: its count of domains was read as one of entities. */}
        <Section
          title="Entities by domain"
          description={e.total > 0 ? `${counted(e.total, "entity", "entities")} in ${counted(d.domains.length, "domain")}, the largest first.` : undefined}
          flush
        >
          {d.domains.length > 0 ? (
            // Every domain, a few at a time: a chart's "Other" hid most of
            // them, and "Cover 8, 0%" said nothing (#651's try-out).
            <Shown items={d.domains} total={d.domains.length}>
              {(x) => (
                <Row
                  key={x.domain}
                  primary={x.name || domainWords(x.domain)}
                  trailing={<span className="text-sm text-ink-85">{grouped(x.count)}</span>}
                  below={<UsageBar ratio={largest > 0 ? x.count / largest : 0} tone="info" className="h-1" />}
                />
              )}
            </Shown>
          ) : (
            <EmptyRow>No entities yet.</EmptyRow>
          )}
        </Section>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <Section
            title="Integrations"
            count={unread("integrations") ? undefined : troubledCount > 0 ? troubledCount : undefined}
            description={
              troubledCount > 0
                ? `${grouped(troubledCount)} of ${counted(d.integrations.total, "integration")} didn't set up, or couldn't be unloaded, on Home Assistant's Devices & services page. One meant to be off can be disabled there.`
                : undefined
            }
            flush
          >
            {unread("integrations") ? (
              <EmptyRow>{why("integrations")}.</EmptyRow>
            ) : d.integrations.troubled.length > 0 ? (
              <Shown items={d.integrations.troubled} total={troubledCount}>
                {(x) => (
                  <Row
                    key={x.id}
                    wrap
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
            title="Automations off"
            count={a.total - a.on}
            description={a.total - a.on > 0 ? "The unavailable first: one is unavailable when its configuration has an error." : undefined}
            flush
          >
            {d.automationsOff.length > 0 ? (
              <Shown items={d.automationsOff} total={a.total - a.on}>
                {(x) => <AutomationRow key={x.id} automation={x} now={now} />}
              </Shown>
            ) : (
              <EmptyRow>{a.total > 0 ? `All ${counted(a.total, "automation")} on.` : "No automations yet."}</EmptyRow>
            )}
          </Section>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Section title="Updates" count={d.updateCount} flush>
            {d.updates.length > 0 ? (
              <Shown items={d.updates} total={d.updateCount}>
                {(u) => (
                  <Row
                    key={u.id}
                    wrap
                    leading={<GlyphBubble name="download" tone="info" />}
                    primary={u.name}
                    secondary={[u.installed ? `${u.installed} installed` : null, u.latest ? `${u.latest} available` : null].filter(Boolean).join(" · ")}
                    // A label, not a button: only one being installed says so.
                    trailing={u.installing ? <span className="text-xs text-ink-55">Installing</span> : undefined}
                  />
                )}
              </Shown>
            ) : (
              <EmptyRow>No updates waiting.</EmptyRow>
            )}
          </Section>

          <Section
            title="Low batteries"
            count={d.lowBatteries}
            description={d.lowBatteries > 0 ? `Below ${HA_BATTERY_LOW}%, the lowest first.` : undefined}
            flush
          >
            {d.batteries.length > 0 ? (
              <Shown items={d.batteries} total={d.lowBatteries}>
                {(b) => (
                  <Row
                    key={b.id}
                    wrap
                    leading={<Dot tone={b.level !== null && b.level >= 10 ? "warn" : "down"} />}
                    primary={b.name}
                    secondary={<Id id={b.id} />}
                    trailing={<Pill tone={b.level !== null && b.level >= 10 ? "warn" : "down"}>{b.level !== null ? `${b.level}%` : "Low"}</Pill>}
                  />
                )}
              </Shown>
            ) : (
              <EmptyRow>No battery is low.</EmptyRow>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
