"use client";

import { AdminShell } from "./admin-shell";
import { GuestListPanel } from "./guest-list-panel";

/** /admin/guests: every committee role can search and check guests in; only ADMIN/DEVELOPER add guests (API enforces). */
export function AdminGuests() {
  return (
    <AdminShell active="guests" title="Guest list">
      {(session) => <GuestListPanel csrfToken={session.csrfToken} canManage={session.admin.role !== "SCANNER"} role={session.admin.role} adminEmail={session.admin.email} />}
    </AdminShell>
  );
}
