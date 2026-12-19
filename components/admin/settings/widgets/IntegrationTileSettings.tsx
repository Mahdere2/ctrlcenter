"use client";

import type { InstanceOf } from "@/lib/schema";
import { Hint, SelectField } from "../../ui";
import type { InstanceEditorProps } from "./index";

// An integration tile's fields in its editor (Admin → Boards & widgets) (#301): which
// integration, and who sees it. An admin's tile is the one the Monitor
// shows; a tile for members or everyone shows visitors only counts and
// states, and anyone signed in the same with what a media server plays
// (#1165).
export default function IntegrationTileSettings({ w, onChange, integrations }: InstanceEditorProps<"integration">) {
  const tile: InstanceOf<"integration"> = w;
  const chosen = integrations.find((i) => i.id === tile.integration);
  const known = chosen !== undefined;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Integration"
          value={tile.integration}
          onChange={(e) => onChange({ integration: e.target.value })}
        >
          <option value="">Choose one…</option>
          {integrations.map((i) => (
            <option key={i.id} value={i.id}>
              {i.label}
            </option>
          ))}
          {tile.integration && !known && <option value={tile.integration}>{tile.integration} (gone)</option>}
        </SelectField>
        <SelectField
          label="Who sees it"
          value={tile.visibility}
          onChange={(e) => onChange({ visibility: e.target.value === "public" || e.target.value === "members" ? e.target.value : "admin" })}
        >
          <option value="admin">Admins only</option>
          <option value="members">Members</option>
          <option value="public">Everyone</option>
        </SelectField>
      </div>
      <Hint>
        {tile.visibility === "public"
          ? chosen?.plays
            ? "Everyone, admins too, sees a reduced tile: how many streams, and for anyone signed in what's playing — never who's watching, the server's name or errors."
            : "Everyone, admins too, sees a reduced tile: counts and states only — no names, titles, hosts or errors."
          : tile.visibility === "members"
            ? chosen?.plays
              ? "Anyone signed in, admins too, sees what's playing and how many streams, but not who's watching, the server's name or errors."
              : "Anyone signed in, admins too, sees a reduced tile: counts and states only — no names, titles, hosts or errors."
            : // A lighter one has no page: its tile leads to the service (#916).
              chosen?.lite
              ? `Only admins, signed in, see this tile; it opens ${chosen.label} itself.`
              : "Only admins, signed in, see this tile; it opens the integration's page."}
        {integrations.length === 0 && " Set up an integration under Admin → Integrations first."}
      </Hint>
    </>
  );
}
