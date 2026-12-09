"use client";

import { PROOF_MAX_BYTES, PROOF_MIME_TYPES, type RegistrationStatusView } from "@hipmi/contracts";
import { Check, Copy, FileUp, Landmark, QrCode } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { formatRupiah } from "@/lib/format";
import { uploadPaymentProof } from "@/lib/registrations";
import { FollowProofSection } from "./follow-proof-section";

const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("id-ID", { dateStyle: "full", timeStyle: "short", timeZone: "Asia/Jakarta" }) + " WIB" : "–";

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="copy-chip"
      aria-label={copied ? `${label} tersalin` : `Salin ${label}`}
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1800);
        });
      }}
    >
      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      {copied ? "Tersalin" : "Salin"}
    </button>
  );
}

/** Manual transfer instructions + private proof upload (F06-T01/T02). Shown only while payment is expected. */
export function PaymentSection({ data, onUpdated }: { data: RegistrationStatusView; onUpdated: (view: RegistrationStatusView) => void }) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sent, setSent] = useState(false);
  const proof = data.latestProof;
  const underReview = proof?.status === "PENDING";
  const rejected = proof?.status === "REJECTED";
  const instructions = data.paymentInstructions;
  const qris = data.qris;
  const [channel, setChannel] = useState<"bank" | "qris">(instructions ? "bank" : "qris");
  const active = channel === "qris" && qris ? "qris" : instructions ? "bank" : "qris";
  const followDone = Object.values(data.followProofs).every(Boolean);

  function pick(next: File | null) {
    setSent(false);
    setError(null);
    if (!next) return setFile(null);
    if (!(PROOF_MIME_TYPES as readonly string[]).includes(next.type)) {
      setFile(null);
      setError("Pilih foto PNG/JPG atau file PDF.");
      return;
    }
    if (next.size > PROOF_MAX_BYTES) {
      setFile(null);
      setError("Ukuran file maksimal 5 MB. Kompres foto atau kirim tangkapan layar.");
      return;
    }
    setFile(next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file) {
      setError("Pilih file bukti pembayaran dulu.");
      return;
    }
    setUploading(true);
    setError(null);
    const result = await uploadPaymentProof(file);
    setUploading(false);
    if (result.ok) {
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      setSent(true);
      onUpdated(result.data);
      return;
    }
    setError(result.status === 413 ? "Ukuran file maksimal 5 MB." : result.message);
  }

  return (
    <section className="ticket-payment" aria-labelledby="payment-title">
      <h2 id="payment-title" className="reg-heading">Pembayaran</h2>

      {underReview ? (
        <Alert tone="info" title="Bukti pembayaran sedang diverifikasi">
          Panitia mencocokkan bukti dengan mutasi rekening. Slot kamu tetap ditahan selama verifikasi. Bukti v{proof.version} · {proof.originalName} ·{" "}
          {formatDate(proof.uploadedAt)}
        </Alert>
      ) : (
        <p>
          Batas pembayaran: <strong>{formatDate(data.reservationExpiresAt)}</strong>
        </p>
      )}

      {!underReview && data.slots ? (
        data.slots.full ? (
          <Alert tone="danger" title="Slot kategori ini sudah penuh">
            Semua slot sudah terisi peserta yang membayar. <strong>Jangan transfer.</strong> Slot bisa terbuka lagi bila ada pembayaran yang
            ditolak atau dibatalkan; muat ulang halaman ini nanti. Bila sudah terlanjur transfer, hubungi panitia.
          </Alert>
        ) : (
          <p className="slot-note">
            Sisa slot saat ini: <strong>{data.slots.left}</strong>. Slot baru menjadi milikmu setelah bukti transfer diunggah, jadi pastikan
            slot masih tersedia sebelum transfer.
          </p>
        )
      ) : null}

      {rejected ? (
        <Alert tone="danger" title="Bukti pembayaran ditolak panitia">
          Alasan: {proof.rejectionReason ?? "-"}. Unggah bukti yang benar sebelum batas pembayaran.
        </Alert>
      ) : null}

      <FollowProofSection data={data} onUpdated={onUpdated} />

      {sent ? (
        <Alert tone="success" title="Bukti terkirim">
          Panitia akan memverifikasinya. Hasilnya tampil di menu Tiket Saya (masuk dengan nomor pendaftaran + email).
        </Alert>
      ) : null}

      {instructions || qris ? (
        <>
          {instructions && qris ? (
            <div className="pay-channels" role="radiogroup" aria-label="Pilih cara bayar">
              <label className="pay-channel">
                <input type="radio" name="pay-channel" checked={active === "bank"} onChange={() => setChannel("bank")} />
                <span>
                  <Landmark aria-hidden="true" /> Transfer bank
                </span>
              </label>
              <label className="pay-channel">
                <input type="radio" name="pay-channel" checked={active === "qris"} onChange={() => setChannel("qris")} />
                <span>
                  <QrCode aria-hidden="true" /> QRIS
                </span>
              </label>
            </div>
          ) : null}

          {active === "bank" && instructions ? (
            <div className="bank-card transfer-card" key="bank">
              <Landmark className="bank-card-icon" aria-hidden="true" />
              <div>
                <p className="transfer-label">Transfer tepat</p>
                <p className="transfer-amount">
                  {formatRupiah(data.amountIdr)} <CopyButton value={String(data.amountIdr)} label="nominal" />
                </p>
              </div>
              <div>
                <p className="transfer-label">Ke rekening {instructions.bankName}</p>
                <p className="bank-number">
                  {instructions.accountNumber} <CopyButton value={instructions.accountNumber.replace(/[\s-]/g, "")} label="nomor rekening" />
                </p>
                <p className="transfer-holder">a.n. {instructions.accountHolder}</p>
              </div>
              {instructions.notes ? <p className="bank-notes transfer-notes">{instructions.notes}</p> : null}
            </div>
          ) : null}

          {active === "qris" && qris ? (
            <div className="qris-card" key="qris">
              <p className="transfer-label">Bayar tepat</p>
              <p className="transfer-amount">
                {formatRupiah(data.amountIdr)} <CopyButton value={String(data.amountIdr)} label="nominal" />
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element -- private image served only to this registration */}
              <img className="qris-image" src={`/api/v1/registrations/me/qris?v=${encodeURIComponent(qris.version)}`} alt={`QRIS ${qris.merchantName}`} width={256} height={256} />
              <p className="transfer-holder">{qris.merchantName}</p>
              <ol className="qris-steps">
                <li>Scan dengan aplikasi bank atau e-wallet.</li>
                <li>Masukkan nominal tepat {formatRupiah(data.amountIdr)}.</li>
                <li>Simpan tangkapan layar pembayaran berhasil, lalu unggah di bawah.</li>
              </ol>
            </div>
          ) : null}
          <p className="field-hint">Hanya bayar ke rekening/QRIS resmi di halaman ini. Panitia tidak pernah meminta pembayaran lewat chat pribadi.</p>

          {!followDone ? (
            <Alert tone="warning" title="Unggah screenshot follow dulu">
              Tombol unggah bukti pembayaran terbuka setelah kedua screenshot follow Instagram terunggah.
            </Alert>
          ) : null}

          {data.canUploadProof ? (
            <form className="proof-upload" onSubmit={(event) => void submit(event)} noValidate>
              <label htmlFor={inputId} className={["proof-drop", file ? "has-file" : ""].filter(Boolean).join(" ")}>
                <FileUp aria-hidden="true" />
                <span>
                  <strong>{file ? file.name : underReview ? "Ganti bukti pembayaran" : rejected ? "Unggah bukti yang benar" : "Pilih bukti pembayaran"}</strong>
                  <small>{file ? `${(file.size / 1024).toFixed(0)} KB` : "Foto/tangkapan layar PNG/JPG atau PDF, maks. 5 MB"}</small>
                </span>
              </label>
              <input
                ref={inputRef}
                id={inputId}
                className="sr-only"
                type="file"
                accept="image/png,image/jpeg,application/pdf"
                onChange={(event) => pick(event.target.files?.[0] ?? null)}
              />
              {error ? (
                <p className="field-error" role="alert">
                  {error}
                </p>
              ) : null}
              <Button type="submit" variant="primary" loading={uploading} loadingText="Mengunggah…" disabled={!file}>
                Kirim bukti pembayaran
              </Button>
            </form>
          ) : null}
        </>
      ) : (
        <Alert tone="info" title="Instruksi pembayaran sedang disiapkan panitia">
          Rekening/QRIS resmi dan tombol unggah bukti akan tampil di halaman ini. Jangan bayar sebelum instruksi resmi muncul.
        </Alert>
      )}
    </section>
  );
}
