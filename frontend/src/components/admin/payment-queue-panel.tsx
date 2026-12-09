"use client";

import { FOLLOW_ACCOUNTS, formatWhatsapp, type PaymentQueueItem, type PaymentQueueView } from "@hipmi/contracts";
import { ExternalLink, FileText, Search, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert, Skeleton, StatusPill, type Tone } from "@/components/ui/feedback";
import { TextAreaField, TextField } from "@/components/ui/field";
import { approvePayment, fetchPaymentQueue, followProofUrl, proofUrl, rejectPayment, revokePayment, type PaymentQueueFilter } from "@/lib/admin-payments";
import { formatRupiah } from "@/lib/format";

type State = { kind: "loading" } | { kind: "ready"; view: PaymentQueueView; refreshing: boolean } | { kind: "error"; status: number; message: string };
type Notice = { tone: "success" | "warning" | "danger"; title: string; message?: string } | null;

const FILTERS: Array<{ value: PaymentQueueFilter; label: string }> = [
  { value: "PENDING_VERIFICATION", label: "Menunggu" },
  { value: "PAID", label: "Disetujui" },
  { value: "REJECTED", label: "Ditolak" },
  { value: "all", label: "Semua" }
];

const STATUS: Record<string, { label: string; tone: Tone }> = {
  PENDING_VERIFICATION: { label: "Menunggu verifikasi", tone: "warning" },
  PAID: { label: "Disetujui", tone: "success" },
  REJECTED: { label: "Ditolak", tone: "danger" }
};

const PROOF_STATUS: Record<string, string> = { PENDING: "Menunggu", APPROVED: "Disetujui", REJECTED: "Ditolak", SUPERSEDED: "Diganti peserta" };

const formatTime = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

const who = (item: PaymentQueueItem) => item.registration.teamName ?? item.registration.contactName;

export function PaymentQueuePanel({ csrfToken }: { csrfToken: string }) {
  const [status, setStatus] = useState<PaymentQueueFilter>("PENDING_VERIFICATION");
  const [query, setQuery] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [notice, setNotice] = useState<Notice>(null);
  const [selected, setSelected] = useState<PaymentQueueItem | null>(null);
  const firstLoad = useRef(true);

  useEffect(() => {
    const controller = new AbortController();
    const delay = firstLoad.current ? 0 : 300;
    firstLoad.current = false;
    const timer = window.setTimeout(() => {
      setState((current) => (current.kind === "ready" ? { ...current, refreshing: true } : current));
      void fetchPaymentQueue({ status, q: query }, controller.signal).then((result) => {
        if (controller.signal.aborted) return;
        setState(result.ok ? { kind: "ready", view: result.data, refreshing: false } : { kind: "error", status: result.status, message: result.message });
      });
    }, delay);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [status, query, reloadKey]);

  const reload = () => setReloadKey((value) => value + 1);
  const counts = state.kind === "ready" ? state.view.counts : null;

  return (
    <div className="admin-stack guest-stack">
      <dl className="guest-stats" aria-label="Ringkasan verifikasi">
        <div className="is-accent">
          <dt>Menunggu verifikasi</dt>
          <dd>{counts ? counts.PENDING_VERIFICATION : "–"}</dd>
        </div>
        <div>
          <dt>Disetujui</dt>
          <dd>{counts ? counts.PAID : "–"}</dd>
        </div>
        <div>
          <dt>Ditolak</dt>
          <dd>{counts ? counts.REJECTED : "–"}</dd>
        </div>
      </dl>

      {notice ? (
        <Alert tone={notice.tone} title={notice.title}>
          {notice.message}
        </Alert>
      ) : null}

      <section className="admin-panel guest-panel" aria-labelledby="queue-title">
        <h2 id="queue-title" className="payment-mode-title">Bukti transfer</h2>
        <div className="guest-filters">
          <TextField
            label="Cari pembayaran"
            type="search"
            placeholder="No. registrasi, nama, tim, atau email"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            trailing={<Search className="guest-search-icon" aria-hidden="true" />}
            autoComplete="off"
          />
          <div className="guest-segments payment-segments" role="radiogroup" aria-label="Filter status pembayaran">
            {FILTERS.map((filter) => (
              <label key={filter.value} className="guest-segment">
                <input type="radio" name="payment-status" value={filter.value} checked={status === filter.value} onChange={() => setStatus(filter.value)} />
                <span>{filter.label}</span>
              </label>
            ))}
          </div>
        </div>

        {state.kind === "loading" ? (
          <div className="guest-list" role="status">
            <span className="sr-only">Memuat antrean pembayaran…</span>
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} width="100%" height="4.5rem" />
            ))}
          </div>
        ) : null}

        {state.kind === "error" ? (
          <>
            <Alert tone="danger" title={state.status === 403 ? "Akses ditolak" : "Antrean tidak dapat dimuat"}>
              {state.message}
            </Alert>
            {state.status !== 403 ? (
              <Button variant="primary" onClick={reload}>
                Coba lagi
              </Button>
            ) : null}
          </>
        ) : null}

        {state.kind === "ready" && state.view.items.length === 0 ? (
          <div className="guest-empty">
            <Wallet aria-hidden="true" />
            <p className="guest-empty-title">{status === "PENDING_VERIFICATION" && !query.trim() ? "Tidak ada bukti yang menunggu." : "Tidak ada pembayaran yang cocok."}</p>
            <p>{status === "PENDING_VERIFICATION" && !query.trim() ? "Bukti transfer baru dari peserta akan muncul di sini." : "Coba kata kunci lain atau ubah filter."}</p>
          </div>
        ) : null}

        {state.kind === "ready" && state.view.items.length > 0 ? (
          <>
            <p className="guest-count" aria-live="polite">
              {state.refreshing ? "Memperbarui…" : `Menampilkan ${state.view.items.length} dari ${state.view.matched} pembayaran`}
            </p>
            <ul className={["guest-list", state.refreshing ? "is-refreshing" : ""].filter(Boolean).join(" ")} aria-busy={state.refreshing || undefined}>
              {state.view.items.map((item) => {
                const tone = STATUS[item.status] ?? { label: item.status, tone: "neutral" as Tone };
                const latest = item.proofs[0];
                return (
                  <li key={item.attemptId} className={["guest-row", item.status === "PAID" ? "is-in" : ""].filter(Boolean).join(" ")}>
                    <div className="guest-info">
                      <p className="guest-name">{who(item)}</p>
                      <p className="guest-meta">
                        <span className="guest-ref">{item.registration.publicRef}</span>
                        <span>{item.registration.categoryTitle}</span>
                        <span>{formatRupiah(item.amountIdr)}</span>
                      </p>
                      <p className="guest-notes">
                        {latest ? `Bukti v${latest.version} · ${formatTime(latest.uploadedAt)}` : "Belum ada bukti"}
                        {item.reviewedBy ? ` · diputuskan ${item.reviewedBy}` : ""}
                      </p>
                    </div>
                    <div className="guest-action guest-buttons">
                      <StatusPill tone={tone.tone}>{tone.label}</StatusPill>
                      <Button variant={item.status === "PENDING_VERIFICATION" ? "accent" : "outline"} size="sm" onClick={() => setSelected(item)}>
                        {item.status === "PENDING_VERIFICATION" ? "Periksa" : "Detail"}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : null}
      </section>

      <ReviewDialog
        item={selected}
        csrfToken={csrfToken}
        onClose={() => setSelected(null)}
        onDecided={(next, decided) => {
          setSelected(null);
          setNotice(next);
          // Reflect the decision at once (counts + list); the reload then reconciles with the server.
          if (decided) {
            setState((current) => {
              if (current.kind !== "ready") return current;
              const counts = { ...current.view.counts, [decided.from]: Math.max(0, current.view.counts[decided.from] - 1) };
              counts[decided.to] += 1;
              const leavesFilter = status === decided.from;
              const items = leavesFilter
                ? current.view.items.filter((entry) => entry.attemptId !== decided.attemptId)
                : current.view.items.map((entry) => (entry.attemptId === decided.attemptId ? { ...entry, status: decided.to } : entry));
              return { ...current, view: { ...current.view, counts, items, matched: leavesFilter ? Math.max(0, current.view.matched - 1) : current.view.matched } };
            });
          }
          reload();
        }}
      />
    </div>
  );
}

function ReviewDialog({
  item,
  csrfToken,
  onClose,
  onDecided
}: {
  item: PaymentQueueItem | null;
  csrfToken: string;
  onClose: () => void;
  onDecided: (notice: NonNullable<Notice>, decided?: { attemptId: string; from: "PENDING_VERIFICATION" | "PAID"; to: "PAID" | "REJECTED" }) => void;
}) {
  const [mode, setMode] = useState<"view" | "reject" | "revoke">("view");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ reason?: string; bankReference?: string; form?: string }>({});
  const [busy, setBusy] = useState<"approve" | "reject" | "revoke" | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);
  if (item && item.attemptId !== lastId) {
    setLastId(item.attemptId);
    setMode("view");
    setReference("");
    setReason("");
    setErrors({});
  }

  const latest = item?.proofs[0];
  const pending = item?.status === "PENDING_VERIFICATION" && latest?.status === "PENDING";

  async function decide(kind: "approve" | "reject") {
    if (!item || !latest) return;
    if (kind === "reject" && reason.trim().length < 5) {
      setErrors({ reason: "Tulis alasan penolakan (minimal 5 karakter). Peserta akan melihat alasan ini." });
      return;
    }
    setBusy(kind);
    setErrors({});
    const result =
      kind === "approve"
        ? await approvePayment(item.attemptId, { proofId: latest.id, bankReference: reference }, csrfToken)
        : await rejectPayment(item.attemptId, { proofId: latest.id, reason }, csrfToken);
    setBusy(null);
    if (result.ok) {
      onDecided(
        kind === "approve"
          ? { tone: "success", title: `${who(item)} disetujui`, message: `${item.registration.publicRef} kini terkonfirmasi. Slot tetap milik peserta.` }
          : { tone: "warning", title: `Bukti ${who(item)} ditolak`, message: "Peserta melihat alasan penolakan dan bisa mengunggah bukti baru sebelum batas waktu." },
        { attemptId: item.attemptId, from: "PENDING_VERIFICATION", to: kind === "approve" ? "PAID" : "REJECTED" }
      );
      return;
    }
    if (["ALREADY_DECIDED", "PROOF_OUTDATED", "REGISTRATION_NOT_PENDING"].includes(result.code)) {
      onDecided({ tone: "warning", title: "Pembayaran sudah berubah", message: result.message });
      return;
    }
    setErrors({ bankReference: result.fieldErrors?.bankReference?.[0], reason: result.fieldErrors?.reason?.[0], form: result.fieldErrors ? undefined : result.message });
  }

  async function revoke() {
    if (!item) return;
    if (reason.trim().length < 5) {
      setErrors({ reason: "Tulis alasan pembatalan (minimal 5 karakter). Peserta akan melihat alasan ini." });
      return;
    }
    setBusy("revoke");
    setErrors({});
    const result = await revokePayment(item.attemptId, reason, csrfToken);
    setBusy(null);
    if (result.ok) {
      onDecided(
        { tone: "warning", title: `Persetujuan ${who(item)} dibatalkan`, message: `${item.registration.publicRef} kembali menunggu pembayaran. Peserta melihat alasan dan bisa mengunggah bukti baru.` },
        { attemptId: item.attemptId, from: "PAID", to: "REJECTED" }
      );
      return;
    }
    if (result.code === "NOT_APPROVED") {
      onDecided({ tone: "warning", title: "Pembayaran sudah berubah", message: result.message });
      return;
    }
    setErrors({ reason: result.fieldErrors?.reason?.[0], form: result.fieldErrors ? undefined : result.message });
  }

  return (
    <Dialog
      open={item !== null}
      size="wide"
      onClose={() => {
        if (!busy) onClose();
      }}
      title={item ? `${item.registration.publicRef} · ${who(item)}` : ""}
      description={pending ? "Cocokkan nominal, nama pengirim, dan tanggal pada bukti dengan mutasi rekening panitia sebelum memutuskan." : undefined}
    >
      {item ? (
        <div className="review-layout">
          <div className="review-proof">
            {latest ? (
              latest.mimeType.startsWith("image/") ? (
                <a href={proofUrl(latest.id)} target="_blank" rel="noreferrer" className="review-image-link">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private, session-authorized file; must not go through the image optimizer */}
                  <img src={proofUrl(latest.id)} alt={`Bukti transfer versi ${latest.version} dari ${who(item)}`} />
                </a>
              ) : (
                <div className="review-pdf">
                  <FileText aria-hidden="true" />
                  <p>{latest.originalName}</p>
                  <a className="button button-blue" href={proofUrl(latest.id)} target="_blank" rel="noreferrer">
                    Buka PDF <ExternalLink aria-hidden="true" />
                  </a>
                </div>
              )
            ) : (
              <p className="guest-notes">Belum ada bukti.</p>
            )}
            {item.proofs.length > 1 ? (
              <ul className="review-history" aria-label="Riwayat bukti">
                {item.proofs.map((proof) => (
                  <li key={proof.id}>
                    <a href={proofUrl(proof.id)} target="_blank" rel="noreferrer">
                      v{proof.version}
                    </a>{" "}
                    · {PROOF_STATUS[proof.status] ?? proof.status} · {formatTime(proof.uploadedAt)}
                    {proof.rejectionReason ? ` · "${proof.rejectionReason}"` : ""}
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="review-follows">
              <p className="field-label">Screenshot follow Instagram</p>
              <ul>
                {FOLLOW_ACCOUNTS.map((account) => {
                  const shot = item.followProofs.find((proof) => proof.account === account.key);
                  return (
                    <li key={account.key}>
                      {shot ? (
                        <a href={followProofUrl(shot.id)} target="_blank" rel="noreferrer" className="review-follow-thumb">
                          {/* eslint-disable-next-line @next/next/no-img-element -- private, session-authorized file */}
                          <img src={followProofUrl(shot.id)} alt={`Screenshot follow ${account.handle} dari ${who(item)}`} loading="lazy" />
                          <span>{account.handle}</span>
                        </a>
                      ) : (
                        <span className="review-follow-missing">{account.handle}: belum ada</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          <div className="review-details">
            <p className="review-amount">{formatRupiah(item.amountIdr)}</p>
            <dl className="reg-summary">
              <div>
                <dt>Kategori</dt>
                <dd>{item.registration.categoryTitle}</dd>
              </div>
              {item.registration.teamName ? (
                <div>
                  <dt>Tim</dt>
                  <dd>
                    {item.registration.teamName}
                    <span className="ticket-sub">{item.registration.members.join(" · ")}</span>
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>{item.registration.teamName ? "Perwakilan" : "Nama"}</dt>
                <dd>{item.registration.contactName}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{item.registration.email}</dd>
              </div>
              {item.registration.whatsapp ? (
                <div>
                  <dt>WhatsApp</dt>
                  <dd>
                    <a className="text-link" href={`https://wa.me/${item.registration.whatsapp}`} target="_blank" rel="noopener noreferrer">
                      {formatWhatsapp(item.registration.whatsapp)}
                    </a>
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>Delegasi</dt>
                <dd>
                  {item.registration.delegationType === "HIPMI_PT" ? "Anggota HIPMI PT UNJ" : "Eksternal"}
                  {item.registration.institution ? ` · ${item.registration.institution}` : ""}
                </dd>
              </div>
            </dl>

            {pending ? (
              mode === "view" ? (
                <>
                  <TextField
                    label="Referensi mutasi bank"
                    maxLength={80}
                    value={reference}
                    onChange={(event) => {
                      setReference(event.target.value);
                      setErrors({});
                    }}
                    hint="Opsional. Nomor/berita mutasi; satu referensi hanya bisa mengonfirmasi satu pembayaran."
                    error={errors.bankReference}
                    autoComplete="off"
                  />
                  {errors.form ? <Alert tone="danger">{errors.form}</Alert> : null}
                  <div className="dialog-footer">
                    <Button variant="outline" onClick={() => setMode("reject")} disabled={busy !== null}>
                      Tolak
                    </Button>
                    <Button variant="primary" loading={busy === "approve"} loadingText="Menyetujui…" onClick={() => void decide("approve")}>
                      Setujui pembayaran
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <TextAreaField
                    label="Alasan penolakan"
                    required
                    maxLength={300}
                    rows={3}
                    value={reason}
                    onChange={(event) => {
                      setReason(event.target.value);
                      setErrors({});
                    }}
                    hint="Ditampilkan ke peserta, mis. nominal kurang Rp25.000 atau bukti tidak terbaca."
                    error={errors.reason}
                  />
                  {errors.form ? <Alert tone="danger">{errors.form}</Alert> : null}
                  <div className="dialog-footer">
                    <Button variant="outline" onClick={() => setMode("view")} disabled={busy !== null}>
                      Kembali
                    </Button>
                    <Button variant="danger" loading={busy === "reject"} loadingText="Menolak…" onClick={() => void decide("reject")}>
                      Tolak bukti
                    </Button>
                  </div>
                </>
              )
            ) : item.status === "PAID" && mode === "revoke" ? (
              <>
                <Alert tone="warning" title="Batalkan persetujuan?">
                  Pembayaran menjadi ditolak dan pendaftaran kembali menunggu pembayaran (slot dilepas sampai peserta mengunggah bukti baru). Peserta melihat alasan ini dan bisa
                  mengunggah bukti baru. Referensi mutasi dilepas.
                </Alert>
                <TextAreaField
                  label="Alasan pembatalan"
                  required
                  maxLength={300}
                  rows={3}
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    setErrors({});
                  }}
                  hint="Mis. dana belum masuk di mutasi atau salah memilih peserta."
                  error={errors.reason}
                />
                {errors.form ? <Alert tone="danger">{errors.form}</Alert> : null}
                <div className="dialog-footer">
                  <Button variant="outline" onClick={() => setMode("view")} disabled={busy !== null}>
                    Kembali
                  </Button>
                  <Button variant="danger" loading={busy === "revoke"} loadingText="Membatalkan…" onClick={() => void revoke()}>
                    Batalkan persetujuan
                  </Button>
                </div>
              </>
            ) : (
              <>
              <Alert tone={item.status === "PAID" ? "success" : item.status === "REJECTED" ? "warning" : "info"} title={STATUS[item.status]?.label ?? item.status}>
                {item.status === "PAID"
                  ? `Disetujui ${item.reviewedBy ?? ""}${item.confirmedAt ? ` · ${formatTime(item.confirmedAt)}` : ""}${latest?.verifiedBankReference ? ` · ref ${latest.verifiedBankReference}` : ""}`
                  : item.status === "REJECTED"
                    ? `Alasan: ${item.reviewReason ?? "-"}. Menunggu peserta mengunggah bukti baru.`
                    : "Tidak ada keputusan yang diperlukan."}
              </Alert>
              {item.status === "PAID" ? (
                <div className="dialog-footer">
                  <Button variant="outline" onClick={() => setMode("revoke")}>
                    Batalkan persetujuan
                  </Button>
                </div>
              ) : null}
              </>
            )}
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
