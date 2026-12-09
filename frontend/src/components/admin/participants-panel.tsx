"use client";

import { FOLLOW_ACCOUNTS, formatWhatsapp, type ParticipantDetailView, type ParticipantListItem, type ParticipantListView, type ParticipantStage, type ParticipantStatusFilter } from "@hipmi/contracts";
import { Ban, ChevronRight, Mail, Search, Trash2, Undo2, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert, Skeleton, StatusPill, type Tone } from "@/components/ui/feedback";
import { TextAreaField, TextField } from "@/components/ui/field";
import { cancelParticipant, deleteParticipant, fetchParticipant, fetchParticipants, resendTicket, type ParticipantCategoryFilter } from "@/lib/admin-participants";
import { followProofUrl } from "@/lib/admin-payments";
import { UndoCheckInForm } from "./undo-check-in-form";
import { formatRupiah } from "@/lib/format";

const PAGE_SIZE = 25;

const STATUS_FILTERS: Array<{ value: ParticipantStatusFilter; label: string }> = [
  { value: "all", label: "Semua" },
  { value: "awaiting-payment", label: "Belum bayar" },
  { value: "awaiting-review", label: "Verifikasi" },
  { value: "confirmed", label: "Lunas" },
  { value: "checked-in", label: "Hadir" },
  { value: "expired", label: "Kedaluwarsa" }
];
const CATEGORY_FILTERS: Array<{ value: ParticipantCategoryFilter; label: string }> = [
  { value: "all", label: "Semua kategori" },
  { value: "TOURNAMENT", label: "Tournament" },
  { value: "FUN_MATCH", label: "Fun Match" }
];

export const STAGE_LABEL: Record<ParticipantStage, { label: string; tone: Tone }> = {
  AWAITING_PAYMENT: { label: "Menunggu pembayaran", tone: "warning" },
  AWAITING_REVIEW: { label: "Perlu verifikasi", tone: "info" },
  CONFIRMED: { label: "Lunas", tone: "success" },
  CHECKED_IN: { label: "Hadir", tone: "success" },
  EXPIRED: { label: "Kedaluwarsa", tone: "neutral" },
  CANCELLED: { label: "Dibatalkan", tone: "danger" }
};

const PAYMENT_LABEL: Record<string, string> = {
  PENDING_PAYMENT: "Menunggu bukti",
  PENDING_VERIFICATION: "Menunggu verifikasi",
  PAID: "Lunas",
  REJECTED: "Ditolak",
  FAILED: "Gagal",
  EXPIRED: "Kedaluwarsa",
  CANCELLED: "Dibatalkan",
  NEEDS_REVIEW: "Perlu ditinjau",
  REFUNDED: "Dikembalikan"
};
const PROOF_LABEL: Record<string, string> = { PENDING: "menunggu", APPROVED: "disetujui", REJECTED: "ditolak", SUPERSEDED: "diganti" };
const EMAIL_LABEL: Record<string, string> = {
  REGISTRATION_CONFIRMATION: "Konfirmasi pendaftaran",
  PAYMENT_REJECTED: "Bukti ditolak",
  TICKET_DELIVERY: "Tiket QR",
  TICKET_RESEND: "Tiket QR (kirim ulang)",
  PAYMENT_APPROVED: "Pembayaran diterima",
  ADMIN_PAYMENT_NOTIFICATION: "Notifikasi panitia (bukti masuk)"
};
const OUTBOX_LABEL: Record<string, string> = { QUEUED: "antre", PROCESSING: "dikirim", SENT: "terkirim", FAILED: "gagal", CANCELLED: "dibatalkan" };

type ListState =
  | { kind: "loading" }
  | { kind: "ready"; view: ParticipantListView; loadingMore: boolean; refreshing: boolean }
  | { kind: "error"; status: number; message: string };

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

const displayName = (item: ParticipantListItem) => item.teamName ?? item.contactName;

export function ParticipantsPanel({ csrfToken }: { csrfToken: string }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<ParticipantStatusFilter>("all");
  const [category, setCategory] = useState<ParticipantCategoryFilter>("all");
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState<ListState>({ kind: "loading" });
  const [openId, setOpenId] = useState<string | null>(null);
  const firstLoad = useRef(true);

  useEffect(() => {
    const controller = new AbortController();
    const delay = firstLoad.current ? 0 : 300;
    firstLoad.current = false;
    const timer = window.setTimeout(() => {
      setState((current) => (current.kind === "ready" ? { ...current, refreshing: true } : current));
      void fetchParticipants({ q: query, status, category, limit: PAGE_SIZE }, controller.signal).then((result) => {
        if (controller.signal.aborted) return;
        setState(result.ok ? { kind: "ready", view: result.data, loadingMore: false, refreshing: false } : { kind: "error", status: result.status, message: result.message });
      });
    }, delay);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, status, category, reloadKey]);

  async function loadMore() {
    if (state.kind !== "ready") return;
    const current = state.view;
    setState({ kind: "ready", view: current, loadingMore: true, refreshing: false });
    const result = await fetchParticipants({ q: query, status, category, offset: current.items.length, limit: PAGE_SIZE });
    setState({
      kind: "ready",
      view: result.ok ? { ...result.data, items: [...current.items, ...result.data.items] } : current,
      loadingMore: false,
      refreshing: false
    });
  }

  const stats = state.kind === "ready" ? state.view.stats : null;
  const filtered = query.trim() !== "" || status !== "all" || category !== "all";

  return (
    <div className="admin-stack guest-stack">
      <dl className="guest-stats people-stats" aria-label="Ringkasan peserta">
        <div>
          <dt>Pendaftar</dt>
          <dd>{stats ? stats.total : "–"}</dd>
        </div>
        <div>
          <dt>Perlu verifikasi</dt>
          <dd>{stats ? stats.awaitingReview : "–"}</dd>
        </div>
        <div className="is-accent">
          <dt>Lunas</dt>
          <dd>{stats ? stats.confirmed : "–"}</dd>
        </div>
        <div>
          <dt>Hadir</dt>
          <dd>{stats ? stats.checkedIn : "–"}</dd>
        </div>
      </dl>

      {stats && stats.categories.length > 0 ? (
        <ul className="people-quota" aria-label="Kuota per kategori">
          {stats.categories.map((row) => {
            const used = row.confirmed + row.held;
            return (
              <li key={row.type}>
                <div className="people-quota-head">
                  <span className="people-quota-title">{row.title}</span>
                  <span className="people-quota-num">
                    {used}/{row.quota}
                  </span>
                </div>
                <div className="people-quota-bar" role="img" aria-label={`${row.confirmed} lunas dan ${row.held} slot menunggu verifikasi dari kuota ${row.quota}`}>
                  <span className="is-confirmed" style={{ width: `${Math.min(100, (row.confirmed / Math.max(1, row.quota)) * 100)}%` }} />
                  <span className="is-held" style={{ width: `${Math.min(100, (row.held / Math.max(1, row.quota)) * 100)}%` }} />
                </div>
                <p className="people-quota-legend">
                  {row.confirmed} lunas · {row.held} menunggu verifikasi bukti
                </p>
              </li>
            );
          })}
        </ul>
      ) : null}

      <section className="admin-panel guest-panel" aria-labelledby="people-title">
        <div className="guest-toolbar">
          <h2 id="people-title" className="payment-mode-title">
            Daftar pendaftar
          </h2>
          <div className="guest-segments" role="radiogroup" aria-label="Filter kategori">
            {CATEGORY_FILTERS.map((filter) => (
              <label key={filter.value} className="guest-segment">
                <input type="radio" name="people-category" value={filter.value} checked={category === filter.value} onChange={() => setCategory(filter.value)} />
                <span>{filter.label}</span>
              </label>
            ))}
          </div>
        </div>
        <TextField
          label="Cari peserta"
          type="search"
          placeholder="Nomor pendaftaran, nama, tim, email, atau instansi"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          trailing={<Search className="guest-search-icon" aria-hidden="true" />}
          autoComplete="off"
        />
        <div className="guest-segments people-segments" role="radiogroup" aria-label="Filter status">
          {STATUS_FILTERS.map((filter) => (
            <label key={filter.value} className="guest-segment">
              <input type="radio" name="people-status" value={filter.value} checked={status === filter.value} onChange={() => setStatus(filter.value)} />
              <span>{filter.label}</span>
            </label>
          ))}
        </div>

        {state.kind === "loading" ? (
          <div className="guest-list" role="status">
            <span className="sr-only">Memuat peserta…</span>
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} width="100%" height="4.5rem" />
            ))}
          </div>
        ) : null}

        {state.kind === "error" ? (
          <>
            <Alert tone="danger" title={state.status === 403 ? "Akses ditolak" : "Peserta tidak dapat dimuat"}>
              {state.message}
            </Alert>
            {state.status !== 403 && state.status !== 404 ? (
              <Button variant="primary" onClick={() => setReloadKey((value) => value + 1)}>
                Coba lagi
              </Button>
            ) : null}
          </>
        ) : null}

        {state.kind === "ready" && state.view.items.length === 0 ? (
          <div className="guest-empty">
            <Users aria-hidden="true" />
            {state.view.stats.total === 0 ? (
              <>
                <p className="guest-empty-title">Belum ada pendaftar.</p>
                <p>Pendaftaran yang masuk dari halaman publik akan tampil di sini.</p>
              </>
            ) : (
              <>
                <p className="guest-empty-title">Tidak ada peserta yang cocok.</p>
                <p>{filtered ? "Coba kata kunci lain atau ubah filter." : ""}</p>
              </>
            )}
          </div>
        ) : null}

        {state.kind === "ready" && state.view.items.length > 0 ? (
          <>
            <p className="guest-count" aria-live="polite">
              {state.refreshing ? "Memperbarui…" : `Menampilkan ${state.view.items.length} dari ${state.view.matched} pendaftar`}
            </p>
            <ul className={["guest-list", state.refreshing ? "is-refreshing" : ""].filter(Boolean).join(" ")} aria-busy={state.refreshing || undefined}>
              {state.view.items.map((item) => (
                <li key={item.id}>
                  <button type="button" className={["people-row", item.stage === "CHECKED_IN" ? "is-in" : ""].filter(Boolean).join(" ")} onClick={() => setOpenId(item.id)}>
                    <span className="guest-info">
                      <span className="guest-name">{displayName(item)}</span>
                      <span className="guest-meta">
                        <span className="guest-ref">{item.publicRef}</span>
                        <span>{item.category.title}</span>
                        {item.teamName ? <span>{item.contactName}</span> : null}
                        <span>{item.institution ?? (item.delegationType === "HIPMI_PT" ? "HIPMI PT UNJ" : "Eksternal")}</span>
                      </span>
                    </span>
                    <span className="people-side">
                      <StatusPill tone={STAGE_LABEL[item.stage].tone}>{STAGE_LABEL[item.stage].label}</StatusPill>
                      <span className="people-when">{formatDate(item.createdAt)}</span>
                    </span>
                    <ChevronRight className="people-chevron" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            {state.view.items.length < state.view.matched ? (
              <Button variant="outline" className="guest-more" loading={state.loadingMore} loadingText="Memuat…" onClick={() => void loadMore()}>
                Muat lebih banyak
              </Button>
            ) : null}
          </>
        ) : null}
      </section>

      <ParticipantDialog
        id={openId}
        csrfToken={csrfToken}
        onClose={() => setOpenId(null)}
        onChanged={(removed) => {
          if (removed) setOpenId(null);
          setReloadKey((value) => value + 1);
        }}
      />
    </div>
  );
}

type DetailState = { kind: "loading" } | { kind: "ready"; view: ParticipantDetailView } | { kind: "error"; message: string };

function ParticipantDialog({
  id,
  csrfToken,
  onClose,
  onChanged
}: {
  id: string | null;
  csrfToken: string;
  onClose: () => void;
  /** `removed` = the record no longer exists (deleted). */
  onChanged: (removed: boolean) => void;
}) {
  const [state, setState] = useState<DetailState>({ kind: "loading" });
  const [reload, setReload] = useState(0);
  const [resending, setResending] = useState(false);
  const [resendNote, setResendNote] = useState<{ tone: Tone; text: string } | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);
  const [mode, setMode] = useState<"view" | "cancel" | "delete" | "undo">("view");
  const [reason, setReason] = useState("");
  const [confirmRef, setConfirmRef] = useState("");
  const [actionError, setActionError] = useState<{ reason?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  if (id !== lastId) {
    setLastId(id);
    setState({ kind: "loading" });
    setResendNote(null);
    setMode("view");
    setReason("");
    setConfirmRef("");
    setActionError({});
  }

  function openAction(next: "view" | "cancel" | "delete" | "undo") {
    setMode(next);
    setReason("");
    setConfirmRef("");
    setActionError({});
  }

  async function onCancelRegistration() {
    if (!id) return;
    if (reason.trim().length < 5) {
      setActionError({ reason: "Tulis alasan pembatalan (minimal 5 karakter)." });
      return;
    }
    setBusy(true);
    const result = await cancelParticipant(id, reason, csrfToken);
    setBusy(false);
    if (!result.ok) {
      setActionError({ reason: result.fieldErrors?.reason?.[0], form: result.fieldErrors ? undefined : result.message });
      return;
    }
    openAction("view");
    setResendNote({
      tone: result.data.refundToHandle ? "warning" : "success",
      text: result.data.refundToHandle
        ? `${result.data.publicRef} dibatalkan. Peserta ini sudah membayar: refund ditangani panitia secara manual dan tercatat di laporan keuangan.`
        : `${result.data.publicRef} dibatalkan. Slot kembali tersedia.`
    });
    setReload((value) => value + 1);
    onChanged(false);
  }

  async function onDeleteRegistration(publicRef: string) {
    if (!id) return;
    const next: typeof actionError = {};
    if (reason.trim().length < 5) next.reason = "Tulis alasan penghapusan (minimal 5 karakter).";
    if (confirmRef.trim().toUpperCase() !== publicRef) next.confirm = `Ketik ${publicRef} untuk mengonfirmasi.`;
    if (next.reason || next.confirm) {
      setActionError(next);
      return;
    }
    setBusy(true);
    const result = await deleteParticipant(id, reason, csrfToken);
    setBusy(false);
    if (!result.ok) {
      setActionError({ reason: result.fieldErrors?.reason?.[0], form: result.fieldErrors ? undefined : result.message });
      return;
    }
    onChanged(true);
  }

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void fetchParticipant(id, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setState(result.ok ? { kind: "ready", view: result.data } : { kind: "error", message: result.message });
    });
    return () => controller.abort();
  }, [id, reload]);

  async function onResend() {
    if (!id) return;
    setResending(true);
    const result = await resendTicket(id, csrfToken);
    setResending(false);
    if (result.ok) {
      setResendNote(
        result.data.queued
          ? { tone: "success", text: "Email tiket dijadwalkan dan terkirim dalam beberapa detik." }
          : { tone: "warning", text: "Email tiket sebelumnya masih dalam antrean; tidak dibuat duplikat." }
      );
      setReload((value) => value + 1);
    } else {
      setResendNote({ tone: "danger", text: result.message });
    }
  }

  const view = state.kind === "ready" ? state.view : null;
  const canResend = view?.ticket?.status === "ISSUED" && (view.stage === "CONFIRMED" || view.stage === "CHECKED_IN");

  return (
    <Dialog
      open={id !== null}
      onClose={onClose}
      size="wide"
      title={view ? displayName(view) : "Detail peserta"}
      description={view ? `${view.publicRef} · ${view.category.title}` : undefined}
      footer={
        canResend ? (
          <Button variant="primary" icon={<Mail aria-hidden="true" />} loading={resending} loadingText="Menjadwalkan…" onClick={() => void onResend()}>
            Kirim ulang tiket
          </Button>
        ) : undefined
      }
    >
      {state.kind === "loading" ? (
        <div className="review-details" role="status">
          <span className="sr-only">Memuat detail peserta…</span>
          <Skeleton width="100%" height="10rem" />
        </div>
      ) : null}
      {state.kind === "error" ? <Alert tone="danger" title="Detail tidak dapat dimuat">{state.message}</Alert> : null}
      {view ? (
        <div className="review-layout people-detail">
          <div className="review-details">
            <StatusPill tone={STAGE_LABEL[view.stage].tone}>{STAGE_LABEL[view.stage].label}</StatusPill>
            <dl className="reg-summary">
              {view.teamName ? (
                <div>
                  <dt>Tim</dt>
                  <dd>
                    {view.teamName}
                    <span className="ticket-sub">{view.members.join(" · ")}</span>
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>{view.teamName ? "Perwakilan" : "Nama"}</dt>
                <dd>{view.contactName}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{view.email}</dd>
              </div>
              <div>
                <dt>WhatsApp</dt>
                <dd>
                  {view.whatsapp ? (
                    <a className="text-link" href={`https://wa.me/${view.whatsapp}`} target="_blank" rel="noopener noreferrer">
                      {formatWhatsapp(view.whatsapp)}
                    </a>
                  ) : (
                    "–"
                  )}
                </dd>
              </div>
              <div>
                <dt>Follow Instagram</dt>
                <dd>
                  {FOLLOW_ACCOUNTS.map((account) => {
                    const shot = view.followProofs.find((proof) => proof.account === account.key);
                    return (
                      <span key={account.key} className="ticket-sub">
                        {account.handle}:{" "}
                        {shot ? (
                          <a className="text-link" href={followProofUrl(shot.id)} target="_blank" rel="noreferrer">
                            lihat screenshot
                          </a>
                        ) : (
                          "belum ada"
                        )}
                      </span>
                    );
                  })}
                </dd>
              </div>
              <div>
                <dt>Delegasi</dt>
                <dd>
                  {view.delegationType === "HIPMI_PT" ? "HIPMI PT UNJ" : "Eksternal"}
                  {view.institution ? ` · ${view.institution}` : ""}
                </dd>
              </div>
              <div>
                <dt>Didaftarkan</dt>
                <dd>{formatDate(view.createdAt)} WIB</dd>
              </div>
              <div className="reg-summary-total">
                <dt>Biaya</dt>
                <dd>{formatRupiah(view.amountIdr)}</dd>
              </div>
            </dl>
            {resendNote ? <Alert tone={resendNote.tone}>{resendNote.text}</Alert> : null}
          </div>

          <div className="review-details">
            <section className="people-block" aria-label="Pembayaran">
              <h3 className="people-block-title">Pembayaran</h3>
              {view.payments.length === 0 ? <p className="people-muted">Belum ada pembayaran.</p> : null}
              {view.payments.map((payment) => (
                <div key={payment.id} className="people-payment">
                  <p className="people-line">
                    <strong>{PAYMENT_LABEL[payment.status] ?? payment.status}</strong> · {payment.provider === "MANUAL" ? "Manual" : "Midtrans"} · {formatRupiah(payment.amountIdr)}
                  </p>
                  {payment.reviewedBy ? (
                    <p className="people-muted">
                      Ditinjau {payment.reviewedBy}
                      {payment.reviewReason ? ` · ${payment.reviewReason}` : ""}
                    </p>
                  ) : null}
                  {payment.proofs.length > 0 ? (
                    <ol className="review-history">
                      {payment.proofs.map((proof) => (
                        <li key={proof.id}>
                          Bukti v{proof.version} {PROOF_LABEL[proof.status] ?? proof.status} · {formatDate(proof.uploadedAt)}
                          {proof.rejectionReason ? ` · ${proof.rejectionReason}` : ""}
                        </li>
                      ))}
                    </ol>
                  ) : null}
                </div>
              ))}
              {view.stage === "AWAITING_REVIEW" ? (
                <Link className="settings-preview-link" href="/admin/payments">
                  Buka verifikasi pembayaran <ChevronRight aria-hidden="true" />
                </Link>
              ) : null}
            </section>

            <section className="people-block" aria-label="Tiket dan kehadiran">
              <h3 className="people-block-title">Tiket & kehadiran</h3>
              {view.ticket ? (
                <p className="people-line">
                  {view.ticket.status === "ISSUED" ? `Tiket terbit ${formatDate(view.ticket.issuedAt)}` : `Tiket dibatalkan${view.ticket.revokeReason ? `: ${view.ticket.revokeReason}` : ""}`}
                </p>
              ) : (
                <p className="people-muted">Tiket terbit setelah pembayaran diverifikasi.</p>
              )}
              <p className="people-line">{view.checkIn ? `Check-in ${formatDate(view.checkIn.at)} WIB oleh ${view.checkIn.by}` : "Belum check-in."}</p>
            </section>

            <section className="people-block" aria-label="Email">
              <h3 className="people-block-title">Email</h3>
              {view.emails.length === 0 ? <p className="people-muted">Belum ada email.</p> : null}
              <ul className="people-emails">
                {view.emails.map((email, index) => (
                  <li key={`${email.kind}-${email.at}-${index}`}>
                    <span>{EMAIL_LABEL[email.kind] ?? email.kind}</span>
                    <span className={`guest-invite-status ${email.status === "SENT" && !email.previewOnly ? "is-success" : email.status === "FAILED" ? "is-danger" : email.status === "QUEUED" || email.status === "PROCESSING" ? "is-warning" : ""}`}>
                      {email.previewOnly ? "pratinjau lokal" : (OUTBOX_LABEL[email.status] ?? email.status)}
                    </span>
                    <span className="people-muted">{formatDate(email.at)}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="people-block" aria-label="Tindakan admin">
              <h3 className="people-block-title">Tindakan admin</h3>
              {view.cancellation ? (
                <p className="people-line">
                  Dibatalkan{view.cancellation.at ? ` ${formatDate(view.cancellation.at)} WIB` : ""}
                  {view.cancellation.by ? ` oleh ${view.cancellation.by}` : ""}
                  {view.cancellation.reason ? ` · ${view.cancellation.reason}` : ""}
                </p>
              ) : null}
              {mode === "view" ? (
                <>
                  {view.actions.canUndoCheckIn || view.actions.canCancel || view.actions.canDelete ? (
                    <div className="people-actions">
                      {view.actions.canUndoCheckIn ? (
                        <Button variant="outline" size="sm" icon={<Undo2 aria-hidden="true" />} onClick={() => openAction("undo")}>
                          Batalkan check-in
                        </Button>
                      ) : null}
                      {view.actions.canCancel ? (
                        <Button variant="outline" size="sm" icon={<Ban aria-hidden="true" />} onClick={() => openAction("cancel")}>
                          Batalkan pendaftaran
                        </Button>
                      ) : null}
                      {view.actions.canDelete ? (
                        <Button variant="danger" size="sm" icon={<Trash2 aria-hidden="true" />} onClick={() => openAction("delete")}>
                          Hapus permanen
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                  {view.checkIn && !view.actions.canUndoCheckIn && view.actions.undoCheckInBlockedReason ? <p className="people-muted">{view.actions.undoCheckInBlockedReason}</p> : null}
                  {!view.actions.canCancel && view.actions.cancelBlockedReason && !view.cancellation ? <p className="people-muted">{view.actions.cancelBlockedReason}</p> : null}
                  {!view.actions.canDelete && view.actions.deleteBlockedReason && view.actions.canCancel ? <p className="people-muted">Hapus permanen tidak tersedia: {view.actions.deleteBlockedReason}</p> : null}
                </>
              ) : mode === "undo" ? (
                <UndoCheckInForm
                  code={view.publicRef}
                  csrfToken={csrfToken}
                  summary={view.checkIn ? `Check-in ${formatDate(view.checkIn.at)} WIB oleh ${view.checkIn.by}.` : null}
                  onBack={() => openAction("view")}
                  onDone={() => {
                    openAction("view");
                    setResendNote({ tone: "success", text: `Check-in ${view.publicRef} dibatalkan. Peserta bisa di-scan ulang di pintu masuk.` });
                    setReload((value) => value + 1);
                    onChanged(false);
                  }}
                />
              ) : (
                <div className="people-action-form">
                  <Alert tone={mode === "delete" ? "danger" : "warning"} title={mode === "delete" ? "Hapus permanen?" : "Batalkan pendaftaran?"}>
                    {mode === "delete"
                      ? "Data peserta, bukti transfer, dan screenshot follow dihapus selamanya dan tidak bisa dikembalikan. Hanya nomor pendaftaran dan alasan yang tercatat di log audit."
                      : `Status menjadi Dibatalkan, slot kembali tersedia${view.ticket?.status === "ISSUED" ? ", QR tiket tidak berlaku lagi" : ""}, dan email yang masih antre tidak dikirim. Data tetap tersimpan untuk laporan.${view.stage === "CONFIRMED" ? " Peserta ini sudah membayar: refund ditangani panitia secara manual." : ""}`}
                  </Alert>
                  <TextAreaField
                    label={mode === "delete" ? "Alasan penghapusan" : "Alasan pembatalan"}
                    required
                    maxLength={300}
                    rows={3}
                    value={reason}
                    onChange={(event) => {
                      setReason(event.target.value);
                      setActionError({});
                    }}
                    hint={mode === "delete" ? "Mis. pendaftaran ganda atau data uji." : "Mis. peserta mengundurkan diri."}
                    error={actionError.reason}
                  />
                  {mode === "delete" ? (
                    <TextField
                      label={`Ketik ${view.publicRef} untuk konfirmasi`}
                      value={confirmRef}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => {
                        setConfirmRef(event.target.value);
                        setActionError({});
                      }}
                      error={actionError.confirm}
                    />
                  ) : null}
                  {actionError.form ? <Alert tone="danger">{actionError.form}</Alert> : null}
                  <div className="dialog-footer">
                    <Button variant="outline" onClick={() => openAction("view")} disabled={busy}>
                      Kembali
                    </Button>
                    {mode === "delete" ? (
                      <Button variant="danger" loading={busy} loadingText="Menghapus…" onClick={() => void onDeleteRegistration(view.publicRef)}>
                        Hapus permanen
                      </Button>
                    ) : (
                      <Button variant="danger" loading={busy} loadingText="Membatalkan…" onClick={() => void onCancelRegistration()}>
                        Batalkan pendaftaran
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
