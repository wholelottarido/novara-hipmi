"use client";

import { AdminShell } from "./admin-shell";
import { EventSettingsPanel } from "./event-settings-panel";

/** /admin/settings/event: ADMIN and DEVELOPER sessions (API returns 403 for SCANNER). */
export function AdminEventSettings() {
  return (
    <AdminShell active="event-settings" title="Pengaturan acara" requireRole={["ADMIN", "DEVELOPER"]}>
      {(session) => <EventSettingsPanel csrfToken={session.csrfToken} />}
    </AdminShell>
  );
}
