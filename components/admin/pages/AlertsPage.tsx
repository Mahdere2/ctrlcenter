"use client";

import { useAdmin } from "../AdminContext";
import AdminPageFrame from "../AdminPageFrame";
import MonitoringSection from "../settings/MonitoringSection";
import AlertsManager from "../alerts/AlertsManager";
import { SavedAsTyped } from "../useAutosave";

// Alerts (#589): the switch and how sure a failure has to be, then the
// channels as a list that edits in place. The status in the heading is the
// card's autosave; a channel saves from its own editor.
export default function AlertsPage({ edit, section, add }: { edit?: string; section?: string; add?: string }) {
  const { draft } = useAdmin();
  return (
    <AdminPageFrame page="alerts" save={draft}>
      <SavedAsTyped status={draft.status}>
        <MonitoringSection d={draft} only="alerts" />
      </SavedAsTyped>
      <AlertsManager initialEdit={edit} initialSection={section} initialAdd={add} />
    </AdminPageFrame>
  );
}
