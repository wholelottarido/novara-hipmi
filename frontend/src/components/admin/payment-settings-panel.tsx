"use client";

import { Banknote, CircleCheck, CircleDashed, CreditCard } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Skeleton, StatusPill } from "@/components/ui/feedback";
import { TextAreaField } from "@/components/ui/field";
import { changePaymentMode, fetchPaymentSettings, type PaymentModeName, type PaymentSettingsView } from "@/lib/admin-settings";
import { ManualBankSection } from "./manual-bank-section";
import { QrisSection } from "./qris-section";
import { StepUpDialog, type StepUpOutcome } from "./step-up-dialog";

type State =
  | { kind: "loading" }
  | { kind: "ready"; data: PaymentSettingsView }
  | { kind: "error"; status: number; message: string };

type Notice = { tone: "success" | "danger" | "warning"; title: string; message: string } | null;

const MODES: Array<{ mode: PaymentModeName; title: string; description: string; icon: typeof Banknote }> = [
  {
    mode: "MANUAL",
    title: "Transfer manual",
    description: "Peserta transfer bank atau bayar lewat QRIS resmi, lalu mengunggah bukti; panitia memverifikasi dengan mutasi.",
    icon: Banknote
  },
  {
    mode: "MIDTRANS",
    title: "Midtrans",
    description: "Pembayaran otomatis lewat Midtrans. Hanya bisa diaktifkan setelah verifikasi merchant selesai.",
    icon: CreditCard
  }
];

const MODE_LABEL: Record<PaymentModeName, string> = { MANUAL: "Transfer manual", MIDTRANS: "Midtrans" };
const REASON_MIN = 10;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });

export function PaymentSettingsPanel({ csrfToken }: { csrfToken: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState<PaymentModeName | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchPaymentSettings(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setState(result.ok ? { kind: "ready", data: result.data } : { kind: "error", status: result.status, message: result.message });
      setDraft(null);
    });
    return () => controller.abort();
  }, [attempt]);

  const reload = () => {
    setState({ kind: "loading" });
    setAttempt((value) => value + 1);
  };

  if (state.kind === "loading") {
    return (
      <div className="admin-panel" role="status">
        <span className="sr-only">Memuat pengaturan pembayaran…</span>
        <Skeleton width="45%" height="1.5rem" />
        <Skeleton width="100%" height="7rem" />
        <Skeleton width="100%" height="7rem" />
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className="admin-panel">
        <Alert tone="danger" title={state.status === 403 ? "Akses ditolak" : "Pengaturan tidak dapat dimuat"}>
          {state.message}
        </Alert>
        {state.status !== 403 ? (
          <Button variant="primary" onClick={reload}>
            Coba lagi
          </Button>
        ) : null}
      </div>
    );
  }

  const { data } = state;
  const selected = draft ?? data.activeMode;
  const changed = selected !== data.activeMode;

  function selectMode(mode: PaymentModeName) {
    setDraft(mode === data.activeMode ? null : mode);
    setNotice(null);
  }

  function cancelChange() {
    setDraft(null);
    setReason("");
    setReasonError(undefined);
  }

  function openConfirm() {
    if (reason.trim().length < REASON_MIN) {
      setReasonError(`Tulis alasan perubahan, minimal ${REASON_MIN} karakter.`);
      return;
    }
    setReasonError(undefined);
    setDialogOpen(true);
  }

  async function saveMode(grantToken: string): Promise<StepUpOutcome> {
    const result = await changePaymentMode({ activeMode: selected, expectedVersion: data.version, reason: reason.trim() }, csrfToken, grantToken);
    if (result.ok) {
      setDialogOpen(false);
      setReason("");
      setNotice({
        tone: "success",
        title: `Metode diubah ke ${MODE_LABEL[result.data.activeMode]}`,
        message: "Berlaku untuk pendaftaran baru. Pembayaran yang sudah berjalan tetap memakai metode awalnya."
      });
      reload();
      return { done: true };
    }
    if (result.code === "STEP_UP_REQUIRED") return { done: false, retryMessage: "Konfirmasi kedaluwarsa. Masukkan password developer lagi." };
    setDialogOpen(false);
    setNotice({
      tone: result.code === "VERSION_CONFLICT" ? "warning" : "danger",
      title: result.code === "VERSION_CONFLICT" ? "Pengaturan sudah berubah" : "Metode tidak diubah",
      message: result.message
    });
    if (result.code === "VERSION_CONFLICT" || result.code === "MIDTRANS_NOT_READY" || result.code === "MODE_UNCHANGED") reload();
    return { done: false };
  }

  return (
    <div className="admin-stack">
      {notice ? (
        <Alert tone={notice.tone} title={notice.title}>
          {notice.message}
        </Alert>
      ) : null}

      <section className="admin-panel" aria-labelledby="payment-mode-title">
        <div className="payment-mode-head">
          <div>
            <p className="eyebrow">Acara: {data.event.title}</p>
            <h2 id="payment-mode-title" className="payment-mode-title">Metode aktif</h2>
          </div>
          <StatusPill tone={data.activeMode === "MANUAL" ? "info" : "success"}>{MODE_LABEL[data.activeMode]}</StatusPill>
        </div>

        <fieldset className="payment-mode-grid" disabled={!data.changeAvailable || dialogOpen}>
          <legend className="sr-only">Metode pembayaran untuk pendaftaran baru</legend>
          {MODES.map(({ mode, title, description, icon: Icon }) => {
            const isSelected = selected === mode;
            const isCurrent = data.activeMode === mode;
            const blocked = mode === "MIDTRANS" && !data.midtransReady && !isCurrent;
            return (
              <label key={mode} className={["payment-mode-option", blocked ? "is-disabled" : ""].filter(Boolean).join(" ")}>
                <input
                  type="radio"
                  name="payment-mode"
                  value={mode}
                  checked={isSelected}
                  disabled={blocked}
                  onChange={() => selectMode(mode)}
                />
                <span
                  className={["payment-mode-card", isSelected ? "is-selected" : "", blocked ? "is-blocked" : "", isCurrent ? "is-current" : ""]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span className="payment-mode-card-top">
                    <Icon aria-hidden="true" />
                    {isSelected ? <CircleCheck className="payment-mode-check" aria-hidden="true" /> : <CircleDashed className="payment-mode-check" aria-hidden="true" />}
                  </span>
                  {isCurrent ? <span className="payment-mode-current">Aktif sekarang</span> : null}
                  <h3>{title}</h3>
                  <p>{description}</p>
                  {mode === "MIDTRANS" ? (
                    <StatusPill tone={data.midtransReady ? "success" : "warning"}>
                      {data.midtransReady ? "Merchant siap" : "Merchant belum siap"}
                    </StatusPill>
                  ) : null}
                </span>
              </label>
            );
          })}
        </fieldset>

        {changed ? (
          <div className="payment-change">
            <Alert tone="warning" title={`Ganti ke ${MODE_LABEL[selected]}?`}>
              Hanya pendaftaran baru yang memakai metode ini. {data.pendingByProvider[data.activeMode]} pembayaran lewat{" "}
              {MODE_LABEL[data.activeMode]} yang sedang berjalan tetap diproses dengan metode awalnya.
            </Alert>
            <TextAreaField
              label="Alasan perubahan"
              required
              maxLength={500}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                if (reasonError) setReasonError(undefined);
              }}
              hint="Dicatat di audit log bersama nama akun dan waktu perubahan."
              error={reasonError}
            />
            <div className="payment-change-actions">
              <Button variant="outline" onClick={cancelChange}>
                Batal
              </Button>
              <Button variant="primary" onClick={openConfirm}>
                Simpan perubahan
              </Button>
            </div>
          </div>
        ) : data.changeAvailable ? null : (
          <Alert tone="warning" title="Perubahan metode belum tersedia">
            Server belum mengaktifkan perubahan metode pembayaran.
          </Alert>
        )}
      </section>

      <ManualBankSection
        bank={data.manualBank}
        version={data.version}
        csrfToken={csrfToken}
        onSaved={() => {
          setNotice({ tone: "success", title: "Rekening resmi disimpan", message: "Peserta yang menunggu pembayaran langsung melihat rekening ini di halaman status mereka." });
          reload();
        }}
        onConflict={(message) => {
          setNotice({ tone: "warning", title: "Pengaturan sudah berubah", message });
          reload();
        }}
      />

      <QrisSection
        qris={data.manualQris}
        version={data.version}
        csrfToken={csrfToken}
        onChanged={(next) => {
          setNotice({ tone: "success", ...next });
          reload();
        }}
        onConflict={(message) => {
          setNotice({ tone: "warning", title: "Pengaturan sudah berubah", message });
          reload();
        }}
      />

      <section className="admin-panel" aria-labelledby="payment-pending-title">
        <h2 id="payment-pending-title" className="payment-mode-title">Pembayaran berjalan</h2>
        <dl className="payment-stats">
          <div>
            <dt>Transfer manual</dt>
            <dd>{data.pendingByProvider.MANUAL}</dd>
          </div>
          <div>
            <dt>Midtrans</dt>
            <dd>{data.pendingByProvider.MIDTRANS}</dd>
          </div>
        </dl>
        <p className="admin-session-meta">
          Terakhir diubah {formatDate(data.updatedAt)} WIB{data.updatedBy ? ` oleh ${data.updatedBy}` : ""} · versi {data.version}
        </p>
      </section>

      <StepUpDialog
        open={dialogOpen}
        scope="payment-mode:change"
        csrfToken={csrfToken}
        description={`Ganti metode pembayaran ke ${MODE_LABEL[selected]}. Masukkan password developer untuk menyimpan.`}
        onClose={() => setDialogOpen(false)}
        onGranted={saveMode}
      />
    </div>
  );
}
