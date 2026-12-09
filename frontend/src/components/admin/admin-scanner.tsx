"use client";

import { AdminShell } from "./admin-shell";
import { ScannerPanel } from "./scanner-panel";

/** /admin/scanner: every committee role runs the door (the API enforces the same roles). */
export function AdminScanner() {
  return (
    <AdminShell active="scanner" title="Scanner check-in">
      {(session) => <ScannerPanel csrfToken={session.csrfToken} role={session.admin.role} adminEmail={session.admin.email} />}
    </AdminShell>
  );
}
