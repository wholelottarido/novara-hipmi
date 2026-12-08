"use client";

import { AdminShell } from "./admin-shell";
import { PaymentSettingsPanel } from "./payment-settings-panel";

/** /admin/settings/payment: developer sessions only. ADMIN sessions see "Akses ditolak" (API also returns 403). */
export function AdminPaymentSettings() {
  return (
    <AdminShell active="payment-method" title="Metode pembayaran" requireRole={["DEVELOPER"]}>
      {(session) => <PaymentSettingsPanel csrfToken={session.csrfToken} />}
    </AdminShell>
  );
}
