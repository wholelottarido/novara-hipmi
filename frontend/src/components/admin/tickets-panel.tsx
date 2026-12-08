"use client";

import type { TicketDeliveryState, TicketFilter, TicketListItem, TicketListView } from "@hipmi/contracts";
import { Mail, RefreshCw, Search, Ticket } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert, Skeleton, StatusPill, type Tone } from "@/components/ui/feedback";
import { TextAreaField, TextField } from "@/components/ui/field";
import { fetchTickets, reissueTicket, resendTicketEmail } from "@/lib/admin-tickets";

const PAGE_SIZE = 25;
const FILTERS: Array<{ value: TicketFilter; label: string }> = [
  { value: "all", label: "Semua" },
  { value: "undelivered", label: "Belum terkirim" },
  { value: "checked-in", label: "Hadir" },
  { value: "revoked", label: "Dibatalkan" }
];
const REISSUE_SHORTCUTS = ["QR tersebar ke orang lain", "Peserta kehilangan akses email", "Permintaan peserta"];

const DELIVERY: Record<TicketDeliveryState, { label: string; tone: Tone }> = {
  SENT: { label: "Email terkirim", tone: "success" },
  PREVIEW: { label: "Pratinjau lokal", tone: "neutral" },
  QUEUED: { label: "Dalam antrean", tone: "info" },
  FAILED: { label: "Gagal terkirim", tone: "danger" },
  CANCELLED: { label: "Tidak terkirim", tone: "neutral" },
  NONE: { label: "Belum dikirim", tone: "warning" }
};

type ListState =
  | { kind: "loading" }
  | { kind: "ready"; view: TicketListView; loadingMore: boolean; refreshing: boolean }
  | { kind: "error"; status: number; message: string };
type Notice = { tone: Tone; title: string; message?: string } | null;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
const formatDay = (date: Date) => date.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Jakarta" });

export function TicketsPanel({ csrfToken }: { csrfToken: string }) {
  const [query, setQuery] = useState("");
  // Links like /admin/tickets?status=undelivered (from the overview) preselect a filter.
  const [status, setStatus] = useState<TicketFilter>(() => {
    const wanted = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("status");
    return FILTERS.find((filter) => filter.value === wanted)?.value ?? "all";
  });
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState<ListState>({ kind: "loading" });
  const [notice, setNotice] = useState<Notice>(null);
  const [resending, setResending] = useState<string | null>(null);
  const [reissueTarget, setReissueTarget] = useState<TicketListItem | null>(null);
  const firstLoad = useRef(true);

  useEffect(() => {
    const controller = new AbortController();
    const delay = firstLoad.current ? 0 : 300;
    firstLoad.current = false;
    const timer = window.setTimeout(() => {
      setState((current) => (current.kind === "ready" ? { ...current, refreshing: true } : current));
      void fetchTickets({ q: query, status, limit: PAGE_SIZE }, controller.signal).then((result) => {
        if (controller.signal.aborted) return;
        setState(result.ok ? { kind: "ready", view: result.data, loadingMore: false, refreshing: false } : { kind: "error", status: result.status, message: result.message });
      });
    }, delay);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, status, reloadKey]);

  const reload = () => setReloadKey((value) => value + 1);

  async function loadMore() {
    if (state.kind !== "ready") return;
    const current = state.view;
    setState({ kind: "ready", view: current, loadingMore: true, refreshing: false });
    const result = await fetchTickets({ q: query, status, offset: current.items.length, limit: PAGE_SIZE });
    setState({ kind: "ready", view: result.ok ? { ...result.data, items: [...current.items, ...result.data.items] } : current, loadingMore: false, refreshing: false });
  }

  async function onResend(item: TicketListItem) {
    setResending(item.registrationId);
    const result = await resendTicketEmail(item.registrationId, csrfToken);
    setResending(null);
    if (!result.ok) setNotice({ tone: "danger", title: "Tiket tidak dikirim ulang", message: result.message });
    else if (result.data.queued) setNotice({ tone: "success", title: `Tiket ${item.publicRef} dijadwalkan`, message: `Email tiket dikirim ulang ke ${item.email} dalam beberapa detik.` });
    else setNotice({ tone: "warning", title: "Email tiket masih dalam antrean", message: "Email sebelumnya belum selesai dikirim; tidak dibuat duplikat." });
    reload();
  }

  const view = state.kind === "ready" ? state.view : null;
  const stats = view?.stats ?? null;
  const meeting = view?.technicalMeetingAt ? new Date(view.technicalMeetingAt) : null;
  const target = meeting ? new Date(meeting.getTime() - 3 * 24 * 60 * 60 * 1000) : null;

  return (
    <div className="admin-stack guest-stack">
      <dl className="guest-stats people-stats" aria-label="Ringkasan tiket">
        <div>
          <dt>Tiket aktif</dt>
          <dd>{stats ? stats.issued : "–"}</dd>
        </div>
        <div className="is-accent">
          <dt>Terkirim</dt>
          <dd>{stats ? stats.delivered : "–"}</dd>
        </div>
        <div>
          <dt>Belum terkirim</dt>
          <dd>{stats ? stats.undelivered : "–"}</dd>
        </div>
        <div>
          <dt>Hadir</dt>
          <dd>{stats ? stats.checkedIn : "–"}</dd>
        </div>
      </dl>

      {stats && stats.undelivered > 0 ? (
        <Alert tone="warning" title={`${stats.undelivered} peserta belum menerima email tiket`}>
          {stats.failed > 0
            ? `${stats.failed} gagal terkirim setelah beberapa kali dicoba; periksa alamat email lalu kirim ulang. `
            : "Tiket dalam antrean terkirim otomatis; yang lain bisa dikirim ulang dari daftar di bawah. "}
          {meeting && target
            ? `Technical meeting ${formatDay(meeting)}: usahakan semua QR terkirim paling lambat ${formatDay(target)} (H-3).`
            : "Tanggal technical meeting belum diatur."}
        </Alert>
      ) : null}

      {notice ? (
        <Alert tone={notice.tone} title={notice.title}>
          {notice.message}
        </Alert>
      ) : null}

      <section className="admin-panel guest-panel" aria-labelledby="tickets-title">
        <h2 id="tickets-title" className="payment-mode-title">
          Tiket QR peserta
        </h2>
        <div className="guest-filters">
          <TextField
            label="Cari tiket"
            type="search"
            placeholder="Nomor pendaftaran, nama, tim, atau email"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            trailing={<Search className="guest-search-icon" aria-hidden="true" />}
            autoComplete="off"
          />
          <div className="guest-segments tickets-segments" role="radiogroup" aria-label="Filter tiket">
            {FILTERS.map((filter) => (
              <label key={filter.value} className="guest-segment">
                <input type="radio" name="ticket-status" value={filter.value} checked={status === filter.value} onChange={() => setStatus(filter.value)} />
                <span>{filter.label}</span>
              </label>
            ))}
          </div>
        </div>

        {state.kind === "loading" ? (
          <div className="guest-list" role="status">
            <span className="sr-only">Memuat tiket…</span>
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} width="100%" height="4.5rem" />
            ))}
          </div>
        ) : null}

        {state.kind === "error" ? (
          <>
            <Alert tone="danger" title={state.status === 403 ? "Akses ditolak" : "Tiket tidak dapat dimuat"}>
              {state.message}
            </Alert>
            {state.status !== 403 && state.status !== 404 ? (
              <Button variant="primary" onClick={reload}>
                Coba lagi
              </Button>
            ) : null}
          </>
        ) : null}

        {view && view.items.length === 0 ? (
          <div className="guest-empty">
            <Ticket aria-hidden="true" />
            {view.stats.issued + view.stats.revoked === 0 ? (
              <>
                <p className="guest-empty-title">Belum ada tiket terbit.</p>
                <p>Tiket QR terbit otomatis saat pembayaran peserta disetujui di Verifikasi pembayaran.</p>
              </>
            ) : status === "undelivered" && !query.trim() ? (
              <>
                <p className="guest-empty-title">Tidak ada tiket yang tertunda.</p>
                <p>Semua peserta lunas yang belum hadir sudah menerima email tiket QR.</p>
              </>
            ) : (
              <>
                <p className="guest-empty-title">Tidak ada tiket yang cocok.</p>
                <p>Coba kata kunci lain atau ubah filter.</p>
              </>
            )}
          </div>
        ) : null}

        {view && view.items.length > 0 ? (
          <>
            <p className="guest-count" aria-live="polite">
              {state.kind === "ready" && state.refreshing ? "Memperbarui…" : `Menampilkan ${view.items.length} dari ${view.matched} tiket`}
            </p>
            <ul className={["guest-list", state.kind === "ready" && state.refreshing ? "is-refreshing" : ""].filter(Boolean).join(" ")}>
              {view.items.map((item) => {
                const active = item.ticket.status === "ISSUED";
                const delivery = DELIVERY[item.delivery.state];
                return (
                  <li key={item.registrationId} className={["guest-row", item.checkIn ? "is-in" : "", active ? "" : "is-revoked"].filter(Boolean).join(" ")}>
                    <div className="guest-info">
                      <p className="guest-name">{item.name}</p>
                      <p className="guest-meta">
                        <span className="guest-ref">{item.publicRef}</span>
                        <span>{item.category.title}</span>
                        <span className="guest-email">{item.email}</span>
                      </p>
                      <p className="ticket-states">
                        {active ? <StatusPill tone={delivery.tone}>{delivery.label}</StatusPill> : <StatusPill tone="danger">Tiket dibatalkan</StatusPill>}
                        {item.checkIn ? <StatusPill tone="success">Hadir {formatDate(item.checkIn.at)}</StatusPill> : null}
                        <span className="people-muted">
                          {active ? `Terbit ${formatDate(item.ticket.issuedAt)}` : item.ticket.revokeReason ? `Alasan: ${item.ticket.revokeReason}` : ""}
                        </span>
                      </p>
                      {active && item.delivery.state === "FAILED" && item.delivery.lastError ? (
                        <p className="ticket-error">
                          Gagal setelah {item.delivery.attempts} percobaan: {item.delivery.lastError}
                        </p>
                      ) : null}
                    </div>
                    {active ? (
                      <div className="guest-buttons ticket-actions">
                        {!item.checkIn ? (
                          <Button variant="outline" size="sm" icon={<RefreshCw aria-hidden="true" />} onClick={() => setReissueTarget(item)}>
                            Terbitkan ulang
                          </Button>
                        ) : null}
                        <Button
                          variant="primary"
                          size="sm"
                          icon={<Mail aria-hidden="true" />}
                          loading={resending === item.registrationId}
                          loadingText="Menjadwalkan…"
                          disabled={resending !== null && resending !== item.registrationId}
                          onClick={() => void onResend(item)}
                        >
                          Kirim ulang
                        </Button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {view.items.length < view.matched ? (
              <Button variant="outline" className="guest-more" loading={state.kind === "ready" && state.loadingMore} loadingText="Memuat…" onClick={() => void loadMore()}>
                Muat lebih banyak
              </Button>
            ) : null}
          </>
        ) : null}
      </section>

      <ReissueDialog
        item={reissueTarget}
        csrfToken={csrfToken}
        onClose={() => setReissueTarget(null)}
        onDone={(item) => {
          setReissueTarget(null);
          setNotice({ tone: "success", title: `QR ${item.publicRef} diterbitkan ulang`, message: `QR lama tidak berlaku lagi. Tiket baru dikirim ke ${item.email}.` });
          reload();
        }}
      />
    </div>
  );
}

function ReissueDialog({ item, csrfToken, onClose, onDone }: { item: TicketListItem | null; csrfToken: string; onClose: () => void; onDone: (item: TicketListItem) => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);

  if (item && item.registrationId !== lastId) {
    setLastId(item.registrationId);
    setReason("");
    setError(undefined);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!item) return;
    if (reason.trim().length < 5) {
      setError("Tulis alasan terbit ulang (minimal 5 karakter).");
      return;
    }
    setSaving(true);
    const result = await reissueTicket(item.registrationId, reason.trim(), csrfToken);
    setSaving(false);
    if (result.ok) onDone(item);
    else setError(result.fieldErrors?.reason?.[0] ?? result.message);
  }

  return (
    <Dialog
      open={item !== null}
      onClose={() => {
        if (!saving) onClose();
      }}
      title="Terbitkan ulang QR"
      description="QR lama langsung tidak berlaku di scanner. Peserta menerima email tiket baru dan bisa membuka QR baru di halaman Tiket saya."
    >
      {item ? (
        <form className="dialog-form" onSubmit={(event) => void submit(event)} noValidate>
          <div className="guest-dialog-card">
            <p className="guest-name">{item.name}</p>
            <p className="guest-meta">
              <span className="guest-ref">{item.publicRef}</span>
              <span className="guest-email">{item.email}</span>
            </p>
          </div>
          <TextAreaField
            label="Alasan"
            required
            rows={2}
            maxLength={300}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              setError(undefined);
            }}
            error={error}
          />
          <div className="guest-shortcuts" aria-label="Isi cepat">
            {REISSUE_SHORTCUTS.map((shortcut) => (
              <button
                key={shortcut}
                type="button"
                className={["guest-chip", reason === shortcut ? "is-active" : ""].filter(Boolean).join(" ")}
                onClick={() => {
                  setReason(shortcut);
                  setError(undefined);
                }}
              >
                {shortcut}
              </button>
            ))}
          </div>
          <div className="dialog-footer">
            <Button variant="outline" disabled={saving} onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" variant="danger" icon={<RefreshCw aria-hidden="true" />} loading={saving} loadingText="Menerbitkan…">
              Terbitkan ulang QR
            </Button>
          </div>
        </form>
      ) : null}
    </Dialog>
  );
}
