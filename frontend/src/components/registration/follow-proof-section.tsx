"use client";

import { FOLLOW_ACCOUNTS, FOLLOW_PROOF_MIME_TYPES, PROOF_MAX_BYTES, type FollowAccountKey, type RegistrationStatusView } from "@hipmi/contracts";
import { Check, ExternalLink, ImageUp, Instagram } from "lucide-react";
import { useId, useState } from "react";
import { uploadFollowProof } from "@/lib/registrations";

const formatTime = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }) + " WIB";

/**
 * Registration requirement: follow both Instagram accounts and upload one screenshot per account.
 * The payment proof upload unlocks once both are in (enforced on the server too).
 */
export function FollowProofSection({ data, onUpdated }: { data: RegistrationStatusView; onUpdated: (view: RegistrationStatusView) => void }) {
  const done = FOLLOW_ACCOUNTS.filter((account) => data.followProofs[account.key]).length;
  return (
    <section className="follow-proofs" aria-labelledby="follow-title">
      <div className="follow-head">
        <h3 id="follow-title" className="follow-title">
          Syarat: follow Instagram
        </h3>
        <span className={["follow-count", done === FOLLOW_ACCOUNTS.length ? "is-complete" : ""].filter(Boolean).join(" ")}>
          {done}/{FOLLOW_ACCOUNTS.length} screenshot
        </span>
      </div>
      <p className="field-hint">Follow kedua akun berikut, lalu unggah screenshot profil yang menunjukkan status &quot;Following&quot;. Panitia memeriksanya bersama bukti pembayaran.</p>
      <ul className="follow-list">
        {FOLLOW_ACCOUNTS.map((account) => (
          <FollowRow key={account.key} account={account} uploadedAt={data.followProofs[account.key]} canUpload={data.canUploadFollowProof} onUpdated={onUpdated} />
        ))}
      </ul>
    </section>
  );
}

function FollowRow({
  account,
  uploadedAt,
  canUpload,
  onUpdated
}: {
  account: (typeof FOLLOW_ACCOUNTS)[number];
  uploadedAt: string | null;
  canUpload: boolean;
  onUpdated: (view: RegistrationStatusView) => void;
}) {
  const inputId = useId();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined, key: FollowAccountKey) {
    setError(null);
    if (!file) return;
    if (!(FOLLOW_PROOF_MIME_TYPES as readonly string[]).includes(file.type)) return setError("Pilih screenshot PNG atau JPG.");
    if (file.size > PROOF_MAX_BYTES) return setError("Ukuran file maksimal 5 MB.");
    setUploading(true);
    const result = await uploadFollowProof(key, file);
    setUploading(false);
    if (result.ok) onUpdated(result.data);
    else setError(result.status === 413 ? "Ukuran file maksimal 5 MB." : result.message);
  }

  return (
    <li className={["follow-row", uploadedAt ? "is-done" : ""].filter(Boolean).join(" ")}>
      <span className="follow-icon" aria-hidden="true">
        {uploadedAt ? <Check /> : <Instagram />}
      </span>
      <span className="follow-info">
        <strong>{account.label}</strong>
        <a className="text-link" href={account.url} target="_blank" rel="noopener noreferrer">
          {account.handle}
          <ExternalLink aria-hidden="true" />
          <span className="sr-only"> (buka Instagram di tab baru)</span>
        </a>
        <small aria-live="polite">{uploading ? "Mengunggah…" : uploadedAt ? `Screenshot terunggah · ${formatTime(uploadedAt)}` : "Belum ada screenshot"}</small>
        {error ? (
          <small className="field-error" role="alert">
            {error}
          </small>
        ) : null}
      </span>
      {canUpload ? (
        <>
          <label htmlFor={inputId} className={["button", uploadedAt ? "button-outline" : "button-blue", "button-small", "follow-upload", uploading ? "is-busy" : ""].filter(Boolean).join(" ")}>
            <ImageUp aria-hidden="true" />
            {uploadedAt ? "Ganti" : "Unggah"}
            <span className="sr-only"> screenshot follow {account.handle}</span>
          </label>
          <input
            id={inputId}
            className="sr-only"
            type="file"
            accept="image/png,image/jpeg"
            disabled={uploading}
            onChange={(event) => {
              void pick(event.target.files?.[0], account.key);
              event.target.value = "";
            }}
          />
        </>
      ) : null}
    </li>
  );
}
