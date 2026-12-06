import type { Metadata } from "next";
import { AdminSessionGate } from "@/components/admin/admin-session-gate";

export const metadata: Metadata = {
  title: "Panel panitia · HIPMI Padel",
  robots: { index: false, follow: false }
};

export default function AdminHomePage() {
  return <AdminSessionGate />;
}
