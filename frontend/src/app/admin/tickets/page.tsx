import type { Metadata } from "next";
import { AdminTickets } from "@/components/admin/admin-tickets";
import { PreviewUnavailable } from "@/components/preview/preview-unavailable";
import { PREVIEW_MODE } from "@/lib/preview";

export const metadata: Metadata = {
  title: "Tiket · Panel panitia",
  robots: { index: false, follow: false }
};

export default function TicketsPage() {
  if (PREVIEW_MODE) {
    return <PreviewUnavailable title="Panel panitia." description="Manajemen tiket dinonaktifkan di versi preview dan tidak terhubung ke server." />;
  }
  return <AdminTickets />;
}
