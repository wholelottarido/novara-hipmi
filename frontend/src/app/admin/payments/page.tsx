import type { Metadata } from "next";
import { AdminPayments } from "@/components/admin/admin-payments";
import { PreviewUnavailable } from "@/components/preview/preview-unavailable";
import { PREVIEW_MODE } from "@/lib/preview";

export const metadata: Metadata = {
  title: "Verifikasi pembayaran · Panel panitia",
  robots: { index: false, follow: false }
};

export default function PaymentsPage() {
  if (PREVIEW_MODE) {
    return <PreviewUnavailable title="Panel panitia." description="Verifikasi pembayaran dinonaktifkan di versi preview dan tidak terhubung ke server." />;
  }
  return <AdminPayments />;
}
