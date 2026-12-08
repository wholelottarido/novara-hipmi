import type { Metadata } from "next";
import { AdminScanner } from "@/components/admin/admin-scanner";
import { PreviewUnavailable } from "@/components/preview/preview-unavailable";
import { PREVIEW_MODE } from "@/lib/preview";

export const metadata: Metadata = {
  title: "Scanner check-in · Panel panitia",
  robots: { index: false, follow: false }
};

export default function ScannerPage() {
  if (PREVIEW_MODE) {
    return <PreviewUnavailable title="Panel panitia." description="Scanner check-in dinonaktifkan di versi preview dan tidak terhubung ke server." />;
  }
  return <AdminScanner />;
}
