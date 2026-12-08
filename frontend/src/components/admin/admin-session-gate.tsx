"use client";

import { AdminShell } from "./admin-shell";
import { DashboardPanel } from "./dashboard-panel";

/** Admin overview (/admin, F08-T01). SCANNER sessions receive the door view from the API. */
export function AdminSessionGate() {
  return <AdminShell active="overview" title="Ringkasan">{(session) => <DashboardPanel session={session} />}</AdminShell>;
}
