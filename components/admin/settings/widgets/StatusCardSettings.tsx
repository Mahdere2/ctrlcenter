"use client";

import Link from "next/link";
import { useState } from "react";
import { Hint, SelectField, TextField } from "../../ui";
import { CARD_RANGES, type CardRangeKey } from "@/lib/status";
import { statusMatches } from "@/lib/groups";
import type { InstanceOf } from "@/lib/schema";
import type { InstanceEditorProps } from "./index";

type StatusCard = InstanceOf<"status">;
type About = "all" | "sorted" | "picked";

// A status card's fields in its editor (Admin → Boards & widgets) (#1227):
// a line or a list, and which apps it's about. The checks themselves are
// each app's, under Monitors.
export default function StatusCardSettings({ w, onChange, groups, tags, apps = [], checksOn = true }: InstanceEditorProps<"status">) {
  const { view, range, title, filter } = w;
  // Which apps, as stored; "sorted" and "picked" with nothing chosen yet are
  // stored as every app, so the choice is kept here until something is.
  const [asked, setAsked] = useState<About>("all");
  const about: About = filter.apps.length > 0 ? "picked" : filter.group || filter.tag ? "sorted" : asked;
  const setFilter = (patch: Partial<StatusCard["filter"]>) => onChange({ filter: { ...filter, ...patch } });
  const setAbout = (next: About) => {
    setAsked(next);
    setFilter({ ...(next === "sorted" ? {} : { group: "", tag: "" }), ...(next === "picked" ? {} : { apps: [] }) });
  };
  // Picked once and since deleted, or no longer checked: still listed, to
  // take off the card.
  const gone = filter.apps.filter((id) => !apps.some((a) => a.id === id));
  const pick = (id: string, on: boolean) => {
    setAsked("picked");
    setFilter({ apps: on ? [...filter.apps, id] : filter.apps.filter((x) => x !== id) });
  };
  // Only those with an app that's checked: a group of bookmarks alone would
  // leave the card with nothing to show. The one chosen stays, whatever it is.
  const groupsOf = groups.filter((g) => g.id === filter.group || apps.some((a) => a.group === g.id));
  const tagsOf = tags.filter((t) => t.toLowerCase() === filter.tag.toLowerCase() || apps.some((a) => a.tags.some((x) => x.toLowerCase() === t.toLowerCase())));
  const fits = apps.filter((a) => statusMatches(a, filter)).length;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Shows"
          value={view}
          onChange={(e) => onChange({ view: e.target.value as StatusCard["view"] })}
          hint={view === "list" ? "Up to 12 apps, what’s down first. Where the card is wide enough, each has its history too. An ambient kiosk shows a ring in place of it." : "What’s down, or that all’s well."}
        >
          <option value="summary">One line</option>
          <option value="list">A list of apps</option>
        </SelectField>
        {view === "list" && (
          <SelectField label="Uptime over" value={range} onChange={(e) => onChange({ range: e.target.value as CardRangeKey })}>
            {CARD_RANGES.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </SelectField>
        )}
      </div>
      <TextField
        label="Card title"
        maxLength={60}
        placeholder={view === "list" ? "Status" : "None"}
        value={title}
        onChange={(e) => onChange({ title: e.target.value })}
      />
      <SelectField label="Which apps" value={about} onChange={(e) => setAbout(e.target.value as About)}>
        <option value="all">Every app that’s checked</option>
        <option value="sorted">A group or a tag</option>
        <option value="picked">The ones you pick</option>
      </SelectField>
      {about === "sorted" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Group" value={filter.group} onChange={(e) => (setAsked("sorted"), setFilter({ group: e.target.value }))}>
            <option value="">Any group</option>
            {groupsOf.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
            {filter.group && !groups.some((g) => g.id === filter.group) && <option value={filter.group}>{filter.group} (gone)</option>}
          </SelectField>
          <SelectField label="Tag" value={filter.tag} onChange={(e) => (setAsked("sorted"), setFilter({ tag: e.target.value }))}>
            <option value="">Any tag</option>
            {tagsOf.map((t) => (
              <option key={t} value={t}>
                #{t}
              </option>
            ))}
            {filter.tag && !tags.some((t) => t.toLowerCase() === filter.tag.toLowerCase()) && <option value={filter.tag}>#{filter.tag}</option>}
          </SelectField>
        </div>
      )}
      {about === "picked" && (
        <fieldset>
          <legend className="mb-2 text-sm text-ink-70">Pick the apps{filter.apps.length === 0 && ": until you do, the card is about all of them"}</legend>
          {/* Cut through a row, so it reads as one to scroll. */}
          <div className="-m-1 grid max-h-[14.5rem] grid-cols-1 gap-x-4 overflow-y-auto p-1 pointer-coarse:max-h-[15rem] sm:grid-cols-2">
            {[...apps, ...gone.map((id) => ({ id, name: "An app that’s gone, or no longer checked" }))].map((a) => (
              <label key={a.id} className="flex min-h-9 items-center gap-2 text-sm text-ink-80 pointer-coarse:min-h-11">
                <input
                  type="checkbox"
                  className="accent-focus h-4 w-4 shrink-0 accent-[var(--accent-from)]"
                  checked={filter.apps.includes(a.id)}
                  onChange={(e) => pick(a.id, e.target.checked)}
                />
                <span className="min-w-0 break-words">{a.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {/* There before its words, for a screen reader to say them. */}
      <p role="status" className="text-sm text-ink-70 empty:sr-only">
        {!checksOn ? "Status checks are off, so the card doesn’t show." : apps.length > 0 && fits === 0 ? "No app that’s checked fits, so the card doesn’t show." : ""}
      </p>
      <Hint>
        Everyone sees the apps they see on the Status page. Checks are set up per app, and switched on under{" "}
        <Link href="/admin/checks" className="underline underline-offset-2 hover:text-ink-80">
          Monitors
        </Link>
        .
      </Hint>
    </>
  );
}
