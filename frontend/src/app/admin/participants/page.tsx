import type { Metadata } from "next";
import { AdminParticipants } from "@/components/admin/admin-participants";
import { PreviewUnavailable } from "@/components/preview/preview-unavailable";
import { PREVIEW_MODE } from "@/lib/preview";

export const metadata: Metadata = {
  title: "Peserta · Panel panitia",
  robots: { index: false, follow: false }
};

export default function ParticipantsPage() {
  if (PREVIEW_MODE) {
    return <PreviewUnavailable title="Panel panitia." description="Data peserta dinonaktifkan di versi preview dan tidak terhubung ke server." />;
  }
  return <AdminParticipants />;
}
