"use client";

import type { AdminDashboardView, EventStatusName } from "@hipmi/contracts";
import { ArrowRight, CalendarDays, CircleCheck, MailWarning, ScanLine, Settings2, Ticket, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Skeleton, StatusPill, type Tone } from "@/components/ui/feedback";
import type { AdminSession } from "@/lib/admin-auth";
import { fetchDashboard } from "@/lib/admin-dashboard";
import { formatRupiah } from "@/lib/format";
import { STATE_LABEL } from "./event-settings-panel";
import { STAGE_LABEL } from "./participants-panel";

type State = { kind: "loading" } | { kind: "ready"; view: AdminDashboardView } | { kind: "error"; status: number; message: string };

const EVENT_STATUS: Record<EventStatusName, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft — belum dipublikasikan", tone: "neutral" },
  PUBLISHED: { label: "Dipublikasikan", tone: "success" },
  CLOSED: { label: "Pendaftaran ditutup", tone: "danger" }
};

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
const formatLongDate = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });

function waitingFor(iso: string): string {
  const hours = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
  if (hours < 1) return "kurang dari 1 jam";
  if (hours < 24) return `${hours} jam`;
  return `${Math.floor(hours / 24)} hari`;
}

function percent(part: number, whole: number) {
  return `${Math.min(100, (part / Math.max(1, whole)) * 100)}%`;
}

export function DashboardPanel({ session }: { session: AdminSession }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void fetchDashboard(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setState(result.ok ? { kind: "ready", view: result.data } : { kind: "error", status: result.status, message: result.message });
    });
    return () => controller.abort();
  }, [reload]);

  if (state.kind === "loading") {
    return (
      <div className="admin-stack dash-stack" role="status">
        <span className="sr-only">Memuat ringkasan…</span>
        <Skeleton width="100%" height="6rem" />
        <Skeleton width="100%" height="8rem" />
        <Skeleton width="100%" height="12rem" />
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div className="admin-stack dash-stack">
        <Alert tone={state.status === 404 ? "info" : "danger"} title={state.status === 404 ? "Acara belum dibuat" : "Ringkasan tidak dapat dimuat"}>
          {state.message}
        </Alert>
        {state.status !== 404 ? (
          <Button variant="primary" onClick={() => setReload((value) => value + 1)}>
            Coba lagi
          </Button>
        ) : null}
      </div>
    );
  }

  const { view } = state;
  const full = view.full;
  const status = EVENT_STATUS[view.event.status];

  const actions: Array<{ key: string; icon: ReactNode; title: string; detail: string; href: string; tone: "warn" | "bad" | "info" }> = [];
  if (full) {
    if (view.event.status === "DRAFT") {
      actions.push({ key: "draft", icon: <Settings2 aria-hidden="true" />, title: "Acara masih Draft", detail: "Peserta belum bisa mendaftar. Lengkapi kategori lalu publikasikan.", href: "/admin/settings/event", tone: "info" });
    }
    if (full.revenue.pendingCount > 0) {
      actions.push({
        key: "review",
        icon: <Wallet aria-hidden="true" />,
        title: `${full.revenue.pendingCount} bukti bayar menunggu verifikasi`,
        detail: `${formatRupiah(full.revenue.pendingIdr)}${full.revenue.oldestPendingAt ? ` · terlama menunggu ${waitingFor(full.revenue.oldestPendingAt)}` : ""}`,
        href: "/admin/payments",
        tone: "warn"
      });
    }
    if (full.tickets.undelivered > 0) {
      actions.push({
        key: "tickets",
        icon: <Ticket aria-hidden="true" />,
        title: `${full.tickets.undelivered} peserta belum menerima email tiket`,
        detail: full.tickets.failed > 0 ? `${full.tickets.failed} gagal terkirim — periksa alamat lalu kirim ulang.` : "Kirim ulang dari menu Tiket bila perlu.",
        href: "/admin/tickets?status=undelivered",
        tone: full.tickets.failed > 0 ? "bad" : "warn"
      });
    }
    const otherFailed = full.failedEmails - full.tickets.failed;
    if (otherFailed > 0) {
      actions.push({ key: "mail", icon: <MailWarning aria-hidden="true" />, title: `${otherFailed} email lain gagal terkirim`, detail: "Konfirmasi pendaftaran, penolakan bukti atau undangan tamu.", href: "/admin/participants", tone: "bad" });
    }
  }

  return (
    <div className="admin-stack dash-stack">
      <section className="dash-event" aria-label="Acara">
        <div className="dash-event-main">
          <p className="dash-eyebrow">Acara aktif</p>
          <h2 className="dash-event-title">{view.event.title}</h2>
          <p className="dash-event-meta">
            <CalendarDays aria-hidden="true" />
            {view.event.eventDate ? formatLongDate(view.event.eventDate) : "Tanggal TBA"}
            <span aria-hidden="true">·</span>
            {view.event.venue ?? "Venue TBA"}
          </p>
        </div>
        <div className="dash-event-side">
          <StatusPill tone={status.tone}>{status.label}</StatusPill>
          {full ? <span className="dash-mode">Pembayaran {full.paymentMode === "MANUAL" ? "manual" : "Midtrans"}</span> : null}
        </div>
      </section>

      {full ? (
        <section className="admin-panel dash-actions" aria-labelledby="dash-actions-title">
          <h2 id="dash-actions-title" className="payment-mode-title">
            Perlu tindakan
          </h2>
          {actions.length === 0 ? (
            <p className="dash-clear">
              <CircleCheck aria-hidden="true" /> Semua beres. Tidak ada yang menunggu panitia saat ini.
            </p>
          ) : (
            <ul>
              {actions.map((action) => (
                <li key={action.key}>
                  <Link href={action.href} className={`dash-action is-${action.tone}`}>
                    <span className="dash-action-icon">{action.icon}</span>
                    <span className="dash-action-text">
                      <strong>{action.title}</strong>
                      <span>{action.detail}</span>
                    </span>
                    <ArrowRight className="dash-action-arrow" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {full ? (
        <dl className="guest-stats dash-stats" aria-label="Angka utama">
          <div className="is-accent">
            <dt>Pendapatan terverifikasi</dt>
            <dd className="dash-money">{formatRupiah(full.revenue.verifiedIdr)}</dd>
          </div>
          <div>
            <dt>Menunggu verifikasi</dt>
            <dd className="dash-money">{formatRupiah(full.revenue.pendingIdr)}</dd>
          </div>
          <div>
            <dt>Pendaftar lunas</dt>
            <dd>
              {full.registrations.confirmed}
              <span className="dash-of"> / {full.registrations.total}</span>
            </dd>
          </div>
          <div>
            <dt>Belum bayar</dt>
            <dd>{full.registrations.awaitingPayment}</dd>
          </div>
        </dl>
      ) : null}

      {full && full.categories.length > 0 ? (
        <section aria-labelledby="dash-cat-title" className="dash-section">
          <div className="dash-section-head">
            <h2 id="dash-cat-title" className="payment-mode-title">
              Kuota kategori
            </h2>
            <Link className="settings-preview-link" href="/admin/settings/event">
              Atur kategori <ArrowRight aria-hidden="true" />
            </Link>
          </div>
          <ul className="people-quota">
            {full.categories.map((row) => (
              <li key={row.type}>
                <div className="people-quota-head">
                  <span className="people-quota-title">{row.title}</span>
                  <span className="people-quota-num">
                    {row.confirmed + row.held}/{row.quota}
                  </span>
                </div>
                <StatusPill tone={row.active ? STATE_LABEL[row.state].tone : "neutral"}>{row.active ? STATE_LABEL[row.state].label : "Kategori nonaktif"}</StatusPill>
                <div className="people-quota-bar" role="img" aria-label={`${row.confirmed} lunas dan ${row.held} slot menunggu verifikasi dari kuota ${row.quota}`}>
                  <span className="is-confirmed" style={{ width: percent(row.confirmed, row.quota) }} />
                  <span className="is-held" style={{ width: percent(row.held, row.quota) }} />
                </div>
                <p className="people-quota-legend">
                  {row.confirmed} lunas · {row.held} menunggu verifikasi · sisa {row.remaining} · {row.priceIdr > 0 ? formatRupiah(row.priceIdr) : "harga TBA"}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="admin-panel dash-attendance" aria-labelledby="dash-att-title">
        <div className="dash-section-head">
          <h2 id="dash-att-title" className="payment-mode-title">
            Kehadiran
          </h2>
          <Link href="/admin/scanner" className="button button-blue button-small">
            Buka scanner <ScanLine aria-hidden="true" />
          </Link>
        </div>
        <div className="dash-att-grid">
          <AttendanceMeter label="Peserta lunas" done={view.attendance.participants.checkedIn} total={view.attendance.participants.expected} note="Satu QR untuk satu tim / satu peserta." />
          <AttendanceMeter label="Tamu undangan" done={view.attendance.guests.checkedIn} total={view.attendance.guests.total} note="Check-in tamu wajib verifikasi identitas." />
        </div>
      </section>

      {full ? (
        <section className="admin-panel" aria-labelledby="dash-recent-title">
          <div className="dash-section-head">
            <h2 id="dash-recent-title" className="payment-mode-title">
              Pendaftar terbaru
            </h2>
            <Link className="settings-preview-link" href="/admin/participants">
              Semua peserta <ArrowRight aria-hidden="true" />
            </Link>
          </div>
          {full.recent.length === 0 ? (
            <p className="people-muted">Belum ada pendaftar.</p>
          ) : (
            <ul className="dash-recent">
              {full.recent.map((item) => (
                <li key={item.id}>
                  <span className="dash-recent-name">
                    <strong>{item.teamName ?? item.contactName}</strong>
                    <span className="guest-meta">
                      <span className="guest-ref">{item.publicRef}</span>
                      <span>{item.category.title}</span>
                    </span>
                  </span>
                  <span className="people-side">
                    <StatusPill tone={STAGE_LABEL[item.stage].tone}>{STAGE_LABEL[item.stage].label}</StatusPill>
                    <span className="people-when">{formatDate(item.createdAt)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <p className="admin-session-meta">
        {session.admin.role === "DEVELOPER" ? "Akses developer aktif (menu Metode pembayaran tersedia). " : ""}
        Sesi berakhir {new Date(session.expiresAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" })} WIB.
      </p>
    </div>
  );
}

function AttendanceMeter({ label, done, total, note }: { label: string; done: number; total: number; note: string }) {
  return (
    <div className="dash-meter">
      <p className="dash-meter-label">{label}</p>
      <p className="dash-meter-num">
        {done}
        <span className="dash-of"> / {total}</span>
      </p>
      <div className="people-quota-bar" role="img" aria-label={`${done} dari ${total} sudah hadir`}>
        <span className="is-confirmed" style={{ width: percent(done, total) }} />
      </div>
      <p className="people-quota-legend">{total === 0 ? "Belum ada data." : `${total - done} belum hadir. ${note}`}</p>
    </div>
  );
}
