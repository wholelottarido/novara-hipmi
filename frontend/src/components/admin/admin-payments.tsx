"use client";

import { AdminShell } from "./admin-shell";
import { PaymentQueuePanel } from "./payment-queue-panel";

/** /admin/payments: ADMIN and DEVELOPER sessions (API returns 403 for SCANNER). */
export function AdminPayments() {
  return (
    <AdminShell active="payments" title="Verifikasi pembayaran" requireRole={["ADMIN", "DEVELOPER"]}>
      {(session) => <PaymentQueuePanel csrfToken={session.csrfToken} />}
    </AdminShell>
  );
}
