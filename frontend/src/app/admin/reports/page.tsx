import type { Metadata } from "next";
import { AdminReports } from "@/components/admin/admin-reports";
import { PreviewUnavailable } from "@/components/preview/preview-unavailable";
import { PREVIEW_MODE } from "@/lib/preview";

export const metadata: Metadata = {
  title: "Laporan · Panel panitia",
  robots: { index: false, follow: false }
};

export default function ReportsPage() {
  if (PREVIEW_MODE) {
    return <PreviewUnavailable title="Panel panitia." description="Laporan dinonaktifkan di versi preview dan tidak terhubung ke server." />;
  }
  return <AdminReports />;
}
