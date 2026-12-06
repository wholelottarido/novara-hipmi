import type { Metadata } from "next";
import { AdminSessionGate } from "@/components/admin/admin-session-gate";
import { PreviewUnavailable } from "@/components/preview/preview-unavailable";
import { PREVIEW_MODE } from "@/lib/preview";

export const metadata: Metadata = {
  title: "Panel panitia · HIPMI Padel",
  robots: { index: false, follow: false }
};

export default function AdminHomePage() {
  if (PREVIEW_MODE) {
    return (
      <PreviewUnavailable
        title="Panel panitia."
        description="Panel panitia dinonaktifkan di versi preview dan tidak terhubung ke server."
      />
    );
  }
  return <AdminSessionGate />;
}
