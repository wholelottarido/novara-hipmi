"use client";

import type { StepUpScope } from "@hipmi/contracts";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { PasswordField } from "@/components/ui/field";
import { requestPaymentStepUp } from "@/lib/admin-settings";

/** What the protected action reported after it used the grant. */
export type StepUpOutcome = { done: true } | { done: false; retryMessage: string } | { done: false; retryMessage?: undefined };

/**
 * Developer password confirmation for one sensitive change (PROJECT_SPEC §7.1). The grant token stays in
 * memory only and is handed straight to `onGranted`, which performs the change and reports the outcome.
 */
export function StepUpDialog({
  open,
  scope,
  csrfToken,
  title = "Konfirmasi password developer",
  description,
  confirmLabel = "Konfirmasi & simpan",
  onClose,
  onGranted
}: {
  open: boolean;
  scope: StepUpScope;
  csrfToken: string;
  title?: string;
  description: ReactNode;
  confirmLabel?: string;
  onClose: () => void;
  onGranted: (grantToken: string) => Promise<StepUpOutcome>;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setPassword("");
      setError(undefined);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!password) {
      setError("Masukkan password developer.");
      return;
    }
    setSaving(true);
    setError(undefined);
    const grant = await requestPaymentStepUp(password, csrfToken, scope);
    if (!grant.ok) {
      setSaving(false);
      if (grant.code === "REAUTH_INVALID") setError("Password developer salah.");
      else if (grant.status === 429) setError(`Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil((grant.retryAfterSeconds ?? 60) / 60)} menit.`);
      else setError(grant.message);
      return;
    }
    const outcome = await onGranted(grant.data.grantToken);
    setSaving(false);
    setPassword("");
    if (!outcome.done && outcome.retryMessage) setError(outcome.retryMessage);
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      title={title}
      description={description}
    >
      <form className="dialog-form" onSubmit={(event) => void submit(event)} noValidate>
        <PasswordField
          label="Password developer"
          autoComplete="current-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (error) setError(undefined);
          }}
          error={error}
          autoFocus
        />
        <div className="dialog-footer">
          <Button variant="outline" type="button" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button variant="primary" type="submit" loading={saving} loadingText="Menyimpan…">
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
