"use client";

import type { AdminRole } from "@hipmi/contracts";
import {
  ClipboardList,
  FileText,
  CreditCard,
  LayoutDashboard,
  Lock,
  LogOut,
  ScanLine,
  Settings2,
  Ticket,
  Users,
  Wallet,
  type LucideIcon
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert, Skeleton, StatusPill } from "@/components/ui/feedback";
import { fetchAdminSession, logoutAdmin, type AdminSession } from "@/lib/admin-auth";
import { ADMIN_ROLE_LABEL, adminNavItems, type AdminNavKey } from "@/lib/admin-nav";

type State =
  | { kind: "loading" }
  | { kind: "ready"; session: AdminSession }
  | { kind: "error"; message: string };

const ICONS: Record<AdminNavKey, LucideIcon> = {
  overview: LayoutDashboard,
  participants: Users,
  payments: Wallet,
  tickets: Ticket,
  scanner: ScanLine,
  guests: ClipboardList,
  reports: FileText,
  "event-settings": Settings2,
  "payment-method": CreditCard
};

export function AdminShell({
  active,
  title,
  requireRole,
  children
}: {
  active: AdminNavKey;
  title: string;
  /** Roles allowed to open this page; others see an access-denied panel (the API also returns 403). */
  requireRole?: AdminRole[];
  children: (session: AdminSession) => ReactNode;
}) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchAdminSession(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok) setState({ kind: "ready", session: result.data });
      else if (result.status === 401 || result.status === 404) router.replace("/admin/login");
      else setState({ kind: "error", message: result.message });
    });
    return () => controller.abort();
  }, [router, attempt]);

  async function onLogout() {
    if (state.kind !== "ready") return;
    setLoggingOut(true);
    setLogoutError(null);
    const result = await logoutAdmin(state.session.csrfToken);
    if (result.ok || result.status === 401) {
      router.replace("/admin/login");
      return;
    }
    setLoggingOut(false);
    setLogoutError(result.message);
  }

  const role = state.kind === "ready" ? state.session.admin.role : null;
  const allowed = role !== null && (!requireRole || requireRole.includes(role));
  const items = role ? adminNavItems(role) : [];

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar" aria-label="Navigasi admin">
        <div className="admin-sidebar-brand">
          <span className="wordmark-mark" aria-hidden="true" />
          <span>HIPMI PADEL</span>
        </div>
        <nav>
          <ul>
            {items.map((item) => {
              const Icon = ICONS[item.key];
              const isActive = item.key === active;
              return (
                <li key={item.key}>
                  {item.href ? (
                    <Link
                      className={["admin-nav-item", isActive ? "is-active" : ""].filter(Boolean).join(" ")}
                      href={item.href}
                      aria-current={isActive ? "page" : undefined}
                    >
                      <Icon aria-hidden="true" />
                      {item.label}
                      {item.developerOnly ? <small className="admin-nav-dev">Dev</small> : null}
                    </Link>
                  ) : (
                    <span className="admin-nav-item is-disabled" aria-disabled="true">
                      <Icon aria-hidden="true" />
                      {item.label}
                      <small>Segera</small>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>

      <main id="main-content" className="admin-main" aria-busy={state.kind === "loading"}>
        <header className="admin-topbar">
          <div>
            <p className="eyebrow">Panel panitia</p>
            <h1 className="admin-title">{title}</h1>
          </div>
          {state.kind === "ready" ? (
            <div className="admin-account">
              <div>
                <p className="admin-account-email">{state.session.admin.email}</p>
                <StatusPill tone={state.session.admin.role === "DEVELOPER" ? "warning" : "info"}>
                  {ADMIN_ROLE_LABEL[state.session.admin.role]}
                </StatusPill>
              </div>
              <Button variant="outline" size="sm" icon={<LogOut aria-hidden="true" />} onClick={() => setConfirmLogout(true)}>
                Keluar
              </Button>
            </div>
          ) : state.kind === "loading" ? (
            <div className="admin-account"><Skeleton width="12rem" height="2.75rem" /></div>
          ) : null}
        </header>

        {state.kind === "loading" ? (
          <div className="admin-panel" role="status">
            <span className="sr-only">Memuat sesi…</span>
            <Skeleton width="40%" height="1.5rem" />
            <Skeleton width="80%" />
            <Skeleton width="65%" />
          </div>
        ) : null}

        {state.kind === "error" ? (
          <div className="admin-panel">
            <Alert tone="danger" title="Sesi tidak dapat dimuat">{state.message}</Alert>
            <Button variant="primary" onClick={() => { setState({ kind: "loading" }); setAttempt((value) => value + 1); }}>
              Coba lagi
            </Button>
          </div>
        ) : null}

        {state.kind === "ready" && !allowed ? (
          <div className="admin-panel admin-denied">
            <Lock className="admin-denied-icon" aria-hidden="true" />
            <Alert tone="danger" title="Akses ditolak">
              {requireRole?.length === 1 && requireRole[0] === "DEVELOPER"
                ? "Halaman ini khusus developer. Masuk dengan password developer untuk membukanya."
                : "Halaman ini khusus admin panitia. Akun Anda tidak memiliki akses ke pengaturan ini."}
            </Alert>
            <Link className="button button-blue" href="/admin">Kembali ke ringkasan</Link>
          </div>
        ) : null}

        {state.kind === "ready" && allowed ? children(state.session) : null}
      </main>

      <Dialog
        open={confirmLogout}
        onClose={() => { if (!loggingOut) setConfirmLogout(false); }}
        title="Keluar dari panel?"
        description="Sesi di perangkat ini akan diakhiri. Anda perlu login lagi untuk mengakses panel."
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmLogout(false)} disabled={loggingOut}>Batal</Button>
            <Button variant="primary" loading={loggingOut} loadingText="Keluar…" onClick={() => void onLogout()}>Keluar</Button>
          </>
        }
      >
        {logoutError ? <Alert tone="danger">{logoutError}</Alert> : null}
      </Dialog>
    </div>
  );
}
