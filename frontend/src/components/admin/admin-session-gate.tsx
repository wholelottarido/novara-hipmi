"use client";

import { LayoutDashboard, LogOut, Settings, ScanLine, Ticket, Users, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert, Skeleton, StatusPill } from "@/components/ui/feedback";
import { fetchAdminSession, logoutAdmin, type AdminSession } from "@/lib/admin-auth";

type State =
  | { kind: "loading" }
  | { kind: "ready"; session: AdminSession }
  | { kind: "error"; message: string };

const roleLabel = { ADMIN: "Admin", DEVELOPER: "Developer", SCANNER: "Scanner" } as const;

// Menu modules are listed for orientation only; they are disabled until each task ships.
const plannedModules = [
  { icon: Users, label: "Peserta" },
  { icon: Wallet, label: "Pembayaran" },
  { icon: Ticket, label: "Tiket" },
  { icon: ScanLine, label: "Scanner" },
  { icon: Settings, label: "Pengaturan" }
] as const;

export function AdminSessionGate() {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const [attempt, setAttempt] = useState(0);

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

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar" aria-label="Navigasi admin">
        <div className="admin-sidebar-brand">
          <span className="wordmark-mark" aria-hidden="true" />
          <span>HIPMI PADEL</span>
        </div>
        <nav>
          <ul>
            <li><a className="admin-nav-item is-active" href="/admin" aria-current="page"><LayoutDashboard aria-hidden="true" />Ringkasan</a></li>
            {plannedModules.map((item) => (
              <li key={item.label}>
                <span className="admin-nav-item is-disabled" aria-disabled="true">
                  <item.icon aria-hidden="true" />{item.label}<small>Segera</small>
                </span>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <main id="main-content" className="admin-main" aria-busy={state.kind === "loading"}>
        <header className="admin-topbar">
          <div>
            <p className="eyebrow">Panel panitia</p>
            <h1 className="admin-title">Ringkasan</h1>
          </div>
          {state.kind === "ready" ? (
            <div className="admin-account">
              <div>
                <p className="admin-account-email">{state.session.admin.email}</p>
                <StatusPill tone="info">{roleLabel[state.session.admin.role]}</StatusPill>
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
            <Button variant="primary" onClick={() => { setState({ kind: "loading" }); setAttempt((value) => value + 1); }}>Coba lagi</Button>
          </div>
        ) : null}

        {state.kind === "ready" ? (
          <div className="admin-panel">
            <Alert tone="info" title="Dashboard sedang dibangun">
              Login berhasil. Modul peserta, pembayaran, tiket dan scanner akan aktif bertahap sesuai
              rencana implementasi. Belum ada data acara yang dipublikasikan.
            </Alert>
            <p className="admin-session-meta">
              Sesi berakhir {new Date(state.session.expiresAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" })} WIB.
            </p>
          </div>
        ) : null}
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
