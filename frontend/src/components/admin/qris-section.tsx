"use client";

import { QRIS_MAX_BYTES, QRIS_MIME_TYPES, qrisMerchantSchema, type ManualQrisView } from "@hipmi/contracts";
import { ImageUp, QrCode } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, StatusPill } from "@/components/ui/feedback";
import { TextField } from "@/components/ui/field";
import { qrisPreviewUrl, removeQris, uploadQris } from "@/lib/admin-settings";
import { StepUpDialog, type StepUpOutcome } from "./step-up-dialog";

/**
 * Organizer's static QRIS (owner decision 2026-12-07): the second manual channel next to bank transfer.
 * Participants scan it, pay the exact amount, then upload proof like a transfer. Developer-only + password.
 */
export function QrisSection({
  qris,
  version,
  csrfToken,
  onChanged,
  onConflict
}: {
  qris: ManualQrisView | null;
  version: number;
  csrfToken: string;
  onChanged: (message: { title: string; message: string }) => void;
  onConflict: (message: string) => void;
}) {
  const inputId = useId();
  const [editing, setEditing] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [merchant, setMerchant] = useState(qris?.merchantName ?? "");
  const [errors, setErrors] = useState<{ file?: string; merchant?: string; form?: string }>({});
  const [action, setAction] = useState<"upload" | "remove" | null>(null);

  function pick(next: File | null) {
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    setErrors((current) => ({ ...current, file: undefined, form: undefined }));
    if (!next) return setFile(null);
    if (!(QRIS_MIME_TYPES as readonly string[]).includes(next.type)) {
      setFile(null);
      setErrors({ file: "Pilih gambar PNG atau JPG." });
      return;
    }
    if (next.size > QRIS_MAX_BYTES) {
      setFile(null);
      setErrors({ file: "Ukuran gambar maksimal 2 MB." });
      return;
    }
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }

  function startEdit() {
    setMerchant(qris?.merchantName ?? "");
    pick(null);
    setErrors({});
    setEditing(true);
  }

  function openUpload() {
    const parsed = qrisMerchantSchema.safeParse(merchant);
    const next: typeof errors = {};
    if (!file) next.file = "Pilih gambar QRIS resmi panitia.";
    if (!parsed.success) next.merchant = parsed.error.issues[0]?.message;
    setErrors(next);
    if (Object.keys(next).length === 0) setAction("upload");
  }

  async function run(grantToken: string): Promise<StepUpOutcome> {
    const result =
      action === "remove" ? await removeQris(version, csrfToken, grantToken) : file ? await uploadQris(file, merchant.trim(), version, csrfToken, grantToken) : null;
    if (!result) return { done: false };
    if (result.ok) {
      setAction(null);
      setEditing(false);
      pick(null);
      onChanged(
        action === "remove"
          ? { title: "QRIS dihapus", message: "Peserta kini hanya melihat opsi transfer bank (bila rekening terpasang)." }
          : { title: "QRIS resmi disimpan", message: "Peserta yang menunggu pembayaran kini bisa memilih Transfer bank atau QRIS." }
      );
      return { done: true };
    }
    if (result.code === "STEP_UP_REQUIRED") return { done: false, retryMessage: "Konfirmasi kedaluwarsa. Masukkan password developer lagi." };
    setAction(null);
    if (result.code === "VERSION_CONFLICT") {
      setEditing(false);
      onConflict(result.message);
      return { done: false };
    }
    setErrors({ merchant: result.fieldErrors?.merchantName?.[0], form: result.status === 413 ? "Ukuran gambar maksimal 2 MB." : result.message });
    return { done: false };
  }

  return (
    <section className="admin-panel" aria-labelledby="qris-title">
      <div className="payment-mode-head">
        <div>
          <p className="eyebrow">Pembayaran manual</p>
          <h2 id="qris-title" className="payment-mode-title">QRIS resmi</h2>
        </div>
        <StatusPill tone={qris ? "success" : "neutral"}>{qris ? "Terpasang" : "Belum diisi"}</StatusPill>
      </div>

      {!editing ? (
        <>
          {qris ? (
            <div className="qris-current">
              {/* eslint-disable-next-line @next/next/no-img-element -- private, session-authorized image */}
              <img src={qrisPreviewUrl(qris.updatedAt)} alt={`QRIS ${qris.merchantName}`} />
              <dl className="bank-card">
                <QrCode className="bank-card-icon" aria-hidden="true" />
                <div>
                  <dt>Nama merchant</dt>
                  <dd>{qris.merchantName}</dd>
                </div>
                <div>
                  <dt>Diperbarui</dt>
                  <dd>{new Date(qris.updatedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" })} WIB</dd>
                </div>
              </dl>
            </div>
          ) : (
            <p className="settings-help">Opsional. Tambahkan QRIS statis panitia agar peserta bisa memilih bayar lewat QRIS selain transfer bank.</p>
          )}
          <div className="payment-change-actions">
            {qris ? (
              <Button variant="outline" onClick={() => setAction("remove")}>
                Hapus QRIS
              </Button>
            ) : null}
            <Button variant={qris ? "outline" : "primary"} onClick={startEdit}>
              {qris ? "Ganti QRIS" : "Tambah QRIS"}
            </Button>
          </div>
        </>
      ) : (
        <div className="payment-change">
          <Alert tone="warning" title="Gunakan QRIS resmi panitia">
            Unduh gambar QRIS langsung dari aplikasi merchant/bank panitia. Peserta membayar ke QRIS ini, jadi pastikan nama merchant sesuai.
          </Alert>
          <div className="qris-edit">
            <div className="proof-upload">
              <label htmlFor={inputId} className={["proof-drop", file ? "has-file" : ""].filter(Boolean).join(" ")}>
                <ImageUp aria-hidden="true" />
                <span>
                  <strong>{file ? file.name : "Pilih gambar QRIS"}</strong>
                  <small>{file ? `${(file.size / 1024).toFixed(0)} KB` : "PNG/JPG, maks. 2 MB"}</small>
                </span>
              </label>
              <input id={inputId} className="sr-only" type="file" accept="image/png,image/jpeg" onChange={(event) => pick(event.target.files?.[0] ?? null)} />
              {errors.file ? (
                <p className="field-error" role="alert">
                  {errors.file}
                </p>
              ) : null}
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file */}
            {preview ? <img className="qris-preview" src={preview} alt="Pratinjau QRIS yang dipilih" /> : null}
          </div>
          <TextField label="Nama merchant (sesuai QRIS)" required maxLength={80} value={merchant} onChange={(event) => setMerchant(event.target.value)} error={errors.merchant} autoComplete="off" />
          {errors.form ? <Alert tone="danger">{errors.form}</Alert> : null}
          <div className="payment-change-actions">
            <Button
              variant="outline"
              onClick={() => {
                setEditing(false);
                pick(null);
              }}
            >
              Batal
            </Button>
            <Button variant="primary" onClick={openUpload}>
              Simpan QRIS
            </Button>
          </div>
        </div>
      )}

      <StepUpDialog
        open={action !== null}
        scope="payment-bank:change"
        csrfToken={csrfToken}
        description={action === "remove" ? "Hapus QRIS dari opsi pembayaran peserta. Masukkan password developer untuk melanjutkan." : `Simpan QRIS ${merchant.trim()}. Masukkan password developer untuk menyimpan.`}
        confirmLabel={action === "remove" ? "Konfirmasi & hapus" : "Konfirmasi & simpan"}
        onClose={() => setAction(null)}
        onGranted={run}
      />
    </section>
  );
}
