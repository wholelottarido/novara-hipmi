"use client";

import { AdminShell } from "./admin-shell";
import { ParticipantsPanel } from "./participants-panel";

/** /admin/participants: organizer data (ADMIN/DEVELOPER); SCANNER sessions get 403 from the API too. */
export function AdminParticipants() {
  return (
    <AdminShell active="participants" title="Peserta" requireRole={["ADMIN", "DEVELOPER"]}>
      {(session) => <ParticipantsPanel csrfToken={session.csrfToken} />}
    </AdminShell>
  );
}
