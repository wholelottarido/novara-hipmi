"use client";

import { manualBankConfigSchema, type ManualBankView } from "@hipmi/contracts";
import { Landmark } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, StatusPill } from "@/components/ui/feedback";
import { TextAreaField, TextField } from "@/components/ui/field";
import { updateManualBank } from "@/lib/admin-settings";
import { StepUpDialog, type StepUpOutcome } from "./step-up-dialog";

const EMPTY: ManualBankView = { bankName: "", accountNumber: "", accountHolder: "", notes: "" };
type Errors = Partial<Record<keyof ManualBankView, string>>;

/**
 * Official manual-transfer account (F06-T01). Developer-only and confirmed with the developer password:
 * changing where participants send money is the highest-risk edit in the system.
 */
export function ManualBankSection({
  bank,
  version,
  csrfToken,
  onSaved,
  onConflict
}: {
  bank: ManualBankView | null;
  version: number;
  csrfToken: string;
  onSaved: () => void;
  onConflict: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<ManualBankView>(bank ?? EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [confirming, setConfirming] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const set = (key: keyof ManualBankView) => (value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setFormError(null);
  };

  function startEdit() {
    setForm(bank ?? EMPTY);
    setErrors({});
    setFormError(null);
    setEditing(true);
  }

  function openConfirm() {
    const parsed = manualBankConfigSchema.safeParse(form);
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) next[issue.path[0] as keyof ManualBankView] ??= issue.message;
      setErrors(next);
      return;
    }
    setConfirming(true);
  }

  async function save(grantToken: string): Promise<StepUpOutcome> {
    const parsed = manualBankConfigSchema.parse(form);
    const result = await updateManualBank({ ...parsed, expectedVersion: version }, csrfToken, grantToken);
    if (result.ok) {
      setConfirming(false);
      setEditing(false);
      onSaved();
      return { done: true };
    }
    if (result.code === "STEP_UP_REQUIRED") return { done: false, retryMessage: "Konfirmasi kedaluwarsa. Masukkan password developer lagi." };
    setConfirming(false);
    if (result.code === "VERSION_CONFLICT") {
      setEditing(false);
      onConflict(result.message);
      return { done: false };
    }
    const fields = result.fieldErrors ?? {};
    setErrors(Object.fromEntries(Object.entries(fields).map(([key, messages]) => [key, messages[0]])));
    setFormError(result.message);
    return { done: false };
  }

  return (
    <section className="admin-panel" aria-labelledby="manual-bank-title">
      <div className="payment-mode-head">
        <div>
          <p className="eyebrow">Pembayaran manual</p>
          <h2 id="manual-bank-title" className="payment-mode-title">Rekening resmi</h2>
        </div>
        <StatusPill tone={bank ? "success" : "warning"}>{bank ? "Terpasang" : "Belum diisi"}</StatusPill>
      </div>

      {!editing ? (
        <>
          {bank ? (
            <dl className="bank-card">
              <Landmark className="bank-card-icon" aria-hidden="true" />
              <div>
                <dt>Bank</dt>
                <dd>{bank.bankName}</dd>
              </div>
              <div>
                <dt>Nomor rekening</dt>
                <dd className="bank-number">{bank.accountNumber}</dd>
              </div>
              <div>
                <dt>Atas nama</dt>
                <dd>{bank.accountHolder}</dd>
              </div>
              {bank.notes ? (
                <div>
                  <dt>Catatan untuk peserta</dt>
                  <dd className="bank-notes">{bank.notes}</dd>
                </div>
              ) : null}
            </dl>
          ) : (
            <Alert tone="warning" title="Rekening belum diisi">
              Peserta belum melihat instruksi transfer bank. Acara baru bisa dipublikasikan setelah rekening atau QRIS resmi terpasang.
            </Alert>
          )}
          <div className="payment-change-actions">
            <Button variant={bank ? "outline" : "primary"} onClick={startEdit}>
              {bank ? "Ubah rekening" : "Isi rekening resmi"}
            </Button>
          </div>
        </>
      ) : (
        <div className="payment-change">
          <Alert tone="warning" title="Pastikan data ini benar">
            Peserta mentransfer ke rekening ini. Salin langsung dari buku tabungan/aplikasi bank panitia, lalu periksa ulang setiap digit.
          </Alert>
          <div className="settings-grid">
            <TextField label="Nama bank" required maxLength={60} value={form.bankName} onChange={(event) => set("bankName")(event.target.value)} error={errors.bankName} autoComplete="off" />
            <TextField
              label="Nomor rekening"
              required
              inputMode="numeric"
              maxLength={30}
              value={form.accountNumber}
              onChange={(event) => set("accountNumber")(event.target.value)}
              error={errors.accountNumber}
              autoComplete="off"
            />
            <TextField label="Atas nama" required maxLength={100} value={form.accountHolder} onChange={(event) => set("accountHolder")(event.target.value)} error={errors.accountHolder} autoComplete="off" />
          </div>
          <TextAreaField
            label="Catatan untuk peserta"
            maxLength={300}
            rows={2}
            value={form.notes}
            onChange={(event) => set("notes")(event.target.value)}
            hint="Opsional, mis. cantumkan nomor registrasi di berita transfer."
            error={errors.notes}
          />
          {formError ? <Alert tone="danger">{formError}</Alert> : null}
          <div className="payment-change-actions">
            <Button variant="outline" onClick={() => setEditing(false)}>
              Batal
            </Button>
            <Button variant="primary" onClick={openConfirm}>
              Simpan rekening
            </Button>
          </div>
        </div>
      )}

      <StepUpDialog
        open={confirming}
        scope="payment-bank:change"
        csrfToken={csrfToken}
        description={`Simpan rekening ${form.bankName || "baru"} ${form.accountNumber} a.n. ${form.accountHolder}. Masukkan password developer untuk menyimpan.`}
        onClose={() => setConfirming(false)}
        onGranted={save}
      />
    </section>
  );
}
