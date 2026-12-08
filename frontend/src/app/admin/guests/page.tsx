import type { Metadata } from "next";
import { AdminGuests } from "@/components/admin/admin-guests";
import { PreviewUnavailable } from "@/components/preview/preview-unavailable";
import { PREVIEW_MODE } from "@/lib/preview";

export const metadata: Metadata = {
  title: "Guest list · Panel panitia",
  robots: { index: false, follow: false }
};

export default function GuestsPage() {
  if (PREVIEW_MODE) {
    return <PreviewUnavailable title="Panel panitia." description="Guest list dinonaktifkan di versi preview dan tidak terhubung ke server." />;
  }
  return <AdminGuests />;
}
