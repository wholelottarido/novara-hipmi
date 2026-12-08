import type { Metadata } from "next";
import { AdminPaymentSettings } from "@/components/admin/admin-payment-settings";
import { PreviewUnavailable } from "@/components/preview/preview-unavailable";
import { PREVIEW_MODE } from "@/lib/preview";

export const metadata: Metadata = {
  title: "Metode pembayaran · Panel panitia",
  robots: { index: false, follow: false }
};

export default function PaymentSettingsPage() {
  if (PREVIEW_MODE) {
    return (
      <PreviewUnavailable
        title="Panel panitia."
        description="Pengaturan pembayaran dinonaktifkan di versi preview dan tidak terhubung ke server."
      />
    );
  }
  return <AdminPaymentSettings />;
}
