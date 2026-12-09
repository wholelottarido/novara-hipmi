"use client";

import { AdminShell } from "./admin-shell";
import { ReportsPanel } from "./reports-panel";

/** /admin/reports: printable reports + CSV (ADMIN/DEVELOPER); SCANNER sessions get 403 from the API too. */
export function AdminReports() {
  return (
    <AdminShell active="reports" title="Laporan" requireRole={["ADMIN", "DEVELOPER"]}>
      {() => <ReportsPanel />}
    </AdminShell>
  );
}
