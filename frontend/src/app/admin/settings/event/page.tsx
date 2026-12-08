import type { Metadata } from "next";
import { AdminEventSettings } from "@/components/admin/admin-event-settings";
import { PreviewUnavailable } from "@/components/preview/preview-unavailable";
import { PREVIEW_MODE } from "@/lib/preview";

export const metadata: Metadata = {
  title: "Pengaturan acara · Panel panitia",
  robots: { index: false, follow: false }
};

export default function EventSettingsPage() {
  if (PREVIEW_MODE) {
    return <PreviewUnavailable title="Panel panitia." description="Pengaturan acara dinonaktifkan di versi preview dan tidak terhubung ke server." />;
  }
  return <AdminEventSettings />;
}
