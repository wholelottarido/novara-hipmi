import type { AdminRole } from "@hipmi/contracts";

export type AdminNavKey = "overview" | "participants" | "payments" | "tickets" | "scanner" | "guests" | "reports" | "event-settings" | "payment-method";

export interface AdminNavItem {
  key: AdminNavKey;
  label: string;
  /** Present only for pages that exist; modules still being built are shown as "Segera". */
  href?: string;
  /** Visible only to sessions opened with the developer credential. */
  developerOnly?: boolean;
  /** Hidden from door-only SCANNER sessions (organizer configuration). */
  managerOnly?: boolean;
}

const ITEMS: AdminNavItem[] = [
  { key: "overview", label: "Ringkasan", href: "/admin" },
  { key: "participants", label: "Peserta", href: "/admin/participants", managerOnly: true },
  { key: "payments", label: "Verifikasi pembayaran", href: "/admin/payments", managerOnly: true },
  { key: "tickets", label: "Tiket", href: "/admin/tickets", managerOnly: true },
  { key: "scanner", label: "Scanner check-in", href: "/admin/scanner" },
  { key: "guests", label: "Guest list", href: "/admin/guests" },
  { key: "reports", label: "Laporan", href: "/admin/reports", managerOnly: true },
  { key: "event-settings", label: "Pengaturan acara", href: "/admin/settings/event", managerOnly: true },
  { key: "payment-method", label: "Metode pembayaran", href: "/admin/settings/payment", developerOnly: true }
];

/**
 * Menu for the current session role. Hiding is only a convenience: the backend enforces the same
 * rule (`requireAdmin("DEVELOPER")`) on every developer-only API, including direct calls.
 */
export function adminNavItems(role: AdminRole): AdminNavItem[] {
  return ITEMS.filter((item) => (!item.developerOnly || role === "DEVELOPER") && (!item.managerOnly || role !== "SCANNER"));
}

export const ADMIN_ROLE_LABEL: Record<AdminRole, string> = {
  ADMIN: "Admin",
  DEVELOPER: "Developer",
  SCANNER: "Scanner"
};
