"use client";

import type { CheckInScanView } from "@hipmi/contracts";
import { Undo2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { TextAreaField } from "@/components/ui/field";
import { undoCheckIn } from "@/lib/admin-check-in";

const REASON_SHORTCUTS = ["Salah scan", "Salah orang", "Belum masuk ke lokasi"];

/**
 * Confirm-and-reason step for undoing a check-in (OWN-1209-3). Used by the scanner, the participant
 * detail and the guest list, so the wording and rules stay the same everywhere.
 */
export function UndoCheckInForm({
  code,
  csrfToken,
  summary,
  onDone,
  onBack
}: {
  /** Registration number, invitation code or QR payload. */
  code: string;
  csrfToken: string;
  /** Who and when, e.g. "Tim Garuda · check-in 15.10 WIB oleh panitia@…". */
  summary: ReactNode;
  onDone: (view: CheckInScanView) => void;
  onBack: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  // The button that opened this step is gone: move keyboard focus to the reason field.
  useEffect(() => {
    formRef.current?.querySelector("textarea")?.focus();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (reason.trim().length < 3) {
      setError("Tulis alasan pembatalan (minimal 3 karakter).");
      return;
    }
    setBusy(true);
    const result = await undoCheckIn(code, reason.trim(), csrfToken);
    setBusy(false);
    if (result.ok) {
      onDone(result.data);
      return;
    }
    if (result.fieldErrors?.reason) setError(result.fieldErrors.reason[0]);
    else setFormError(result.message);
  }

  return (
    <form ref={formRef} className="undo-check-in" onSubmit={(event) => void submit(event)} noValidate>
      <Alert tone="warning" title="Batalkan check-in?">
        {summary} Kehadiran ini dihapus dari hitungan hadir, lalu bisa di-scan ulang. Jejaknya tetap tercatat di audit log.
      </Alert>
      <TextAreaField
        label="Alasan pembatalan"
        required
        rows={2}
        maxLength={300}
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
          setError(undefined);
          setFormError(null);
        }}
        error={error}
      />
      <div className="guest-shortcuts" aria-label="Isi cepat alasan">
        {REASON_SHORTCUTS.map((shortcut) => (
          <button
            key={shortcut}
            type="button"
            className={["guest-chip", reason === shortcut ? "is-active" : ""].filter(Boolean).join(" ")}
            onClick={() => {
              setReason(shortcut);
              setError(undefined);
              setFormError(null);
            }}
          >
            {shortcut}
          </button>
        ))}
      </div>
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <div className="undo-check-in-actions">
        <Button type="button" variant="outline" disabled={busy} onClick={onBack}>
          Kembali
        </Button>
        <Button type="submit" variant="danger" icon={<Undo2 aria-hidden="true" />} loading={busy} loadingText="Membatalkan…">
          Batalkan check-in
        </Button>
      </div>
    </form>
  );
}
