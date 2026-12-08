"use client";

import { AdminShell } from "./admin-shell";
import { TicketsPanel } from "./tickets-panel";

/** /admin/tickets: organizer data (ADMIN/DEVELOPER); SCANNER sessions get 403 from the API too. */
export function AdminTickets() {
  return (
    <AdminShell active="tickets" title="Tiket" requireRole={["ADMIN", "DEVELOPER"]}>
      {(session) => <TicketsPanel csrfToken={session.csrfToken} />}
    </AdminShell>
  );
}
