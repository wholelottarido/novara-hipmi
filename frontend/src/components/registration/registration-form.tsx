"use client";

import { FOLLOW_ACCOUNTS, formatWhatsapp, normalizeWhatsapp, registrationCreateRequestSchema, type RegistrationCreatedView, type RegistrationStatusView } from "@hipmi/contracts";
import { ArrowLeft, ArrowRight, Check, Copy, Ticket } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Skeleton } from "@/components/ui/feedback";
import { TextField } from "@/components/ui/field";
import { formatRupiah } from "@/lib/format";
import { createRegistration, fetchMyRegistration } from "@/lib/registrations";
import { AmountRows } from "./amount-rows";
import { PaymentSection } from "./payment-section";

export interface RegistrationCategory {
  type: "TOURNAMENT" | "FUN_MATCH";
  title: string;
  description: string;
  priceIdr: number;
  /** Flat admin fee per registration, shown only in the payment breakdown (0 = none). */
  adminFeeIdr: number;
  teamSize: number | null;
  remaining: number;
  benefits: Array<{ label: string; quantity: number }>;
}

type Step = "data" | "review" | "pay" | "done";
type Errors = Record<string, string | undefined>;

const STEPS: Array<{ key: Step; label: string }> = [
  { key: "data", label: "Data" },
  { key: "review", label: "Periksa" },
  { key: "pay", label: "Bayar" },
  { key: "done", label: "Selesai" }
];

const DELEGATIONS = [
  { value: "HIPMI_PT", label: "Anggota HIPMI PT UNJ", hint: "Terdaftar sebagai anggota HIPMI PT UNJ" },
  { value: "EXTERNAL", label: "Eksternal", hint: "Kampus lain, komunitas, atau umum" }
] as const;


export function RegistrationForm({ category }: { category: RegistrationCategory }) {
  const isTeam = category.type === "TOURNAMENT";
  const teamSize = category.teamSize ?? 2;
  // One key per form: a retried or double-clicked submit returns the same registration.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [step, setStep] = useState<Step>("data");
  const [form, setForm] = useState({
    teamName: "",
    contactName: "",
    members: Array.from({ length: teamSize }, () => ""),
    email: "",
    whatsapp: "",
    delegationType: "" as "" | "HIPMI_PT" | "EXTERNAL",
    institution: ""
  });
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState<{ title: string; message: string; terminal: boolean } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<RegistrationCreatedView | null>(null);
  const [status, setStatus] = useState<RegistrationStatusView | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const payload = (withConsent: boolean) => ({
    categoryType: category.type,
    ...(isTeam ? { teamName: form.teamName, members: form.members } : {}),
    contactName: form.contactName,
    email: form.email,
    whatsapp: form.whatsapp,
    delegationType: form.delegationType || undefined,
    institution: form.institution,
    consent: withConsent,
    idempotencyKey
  });

  function goTo(next: Step) {
    setStep(next);
    // Move focus to the new step heading so keyboard and screen-reader users follow the change.
    requestAnimationFrame(() => headingRef.current?.focus());
  }

  function validateData(): boolean {
    const parsed = registrationCreateRequestSchema.safeParse(payload(true));
    if (parsed.success) {
      setErrors({});
      return true;
    }
    const next: Errors = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".");
      if (key === "delegationType") next[key] = "Pilih asal delegasi.";
      else next[key] ??= issue.message;
    }
    setErrors(next);
    // Take keyboard and screen-reader users straight to the first field that needs fixing.
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.reg-panel [aria-invalid="true"]')?.focus());
    return false;
  }

  const update = (key: "teamName" | "contactName" | "email" | "whatsapp" | "institution") => (value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!consent) {
      setErrors({ consent: "Centang persetujuan untuk melanjutkan." });
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    const response = await createRegistration(registrationCreateRequestSchema.parse(payload(true)));
    setSubmitting(false);
    if (response.ok) {
      setResult(response.data);
      goTo("pay");
      // The registration response set the private cookie: load payment channels for this registration.
      void fetchMyRegistration().then((loaded) => {
        if (loaded.ok) setStatus(loaded.data);
        else setStatusError(loaded.message);
      });
      return;
    }
    if (response.code === "VALIDATION_ERROR" && response.fieldErrors) {
      setErrors(Object.fromEntries(Object.entries(response.fieldErrors).map(([key, messages]) => [key, messages[0]])));
      goTo("data");
      return;
    }
    const terminal = response.code === "CATEGORY_FULL" || response.code === "REGISTRATION_CLOSED";
    setSubmitError({
      title: response.code === "CATEGORY_FULL" ? "Slot sudah penuh" : response.code === "REGISTRATION_CLOSED" ? "Pendaftaran ditutup" : "Pendaftaran belum terkirim",
      message:
        response.status === 429 && response.retryAfterSeconds
          ? `${response.message} (sekitar ${Math.ceil(response.retryAfterSeconds / 60)} menit)`
          : response.message,
      terminal
    });
  }

  const stepIndex = STEPS.findIndex((item) => item.key === step);

  return (
    <div className="reg-form">
      <ol className="reg-steps" aria-label="Langkah pendaftaran">
        {STEPS.map((item, index) => (
          <li key={item.key} className={index < stepIndex ? "is-done" : index === stepIndex ? "is-current" : ""} aria-current={index === stepIndex ? "step" : undefined}>
            <span className="reg-step-dot" aria-hidden="true">{index < stepIndex ? <Check /> : index + 1}</span>
            {item.label}
          </li>
        ))}
      </ol>

      {step === "data" ? (
        <form
          className="reg-panel"
          key="data"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (validateData()) goTo("review");
          }}
        >
          <h2 ref={headingRef} tabIndex={-1} className="reg-heading">
            {isTeam ? "Data tim" : "Data peserta"}
          </h2>
          {isTeam ? (
            <TextField label="Nama tim" required maxLength={60} value={form.teamName} onChange={(event) => update("teamName")(event.target.value)} error={errors.teamName} autoComplete="off" />
          ) : null}
          {isTeam ? (
            <fieldset className="reg-fieldset">
              <legend className="field-label">Pemain ({teamSize} orang)</legend>
              {category.description ? <p className="field-hint">{category.description}</p> : null}
              {form.members.map((member, index) => (
                <TextField
                  key={index}
                  label={`Nama pemain ${index + 1}`}
                  required
                  maxLength={100}
                  value={member}
                  onChange={(event) => {
                    const value = event.target.value;
                    setForm((current) => ({ ...current, members: current.members.map((item, i) => (i === index ? value : item)) }));
                    setErrors((current) => ({ ...current, [`members.${index}`]: undefined, members: undefined }));
                  }}
                  error={errors[`members.${index}`] ?? (index === 0 ? errors.members : undefined)}
                  autoComplete="off"
                />
              ))}
            </fieldset>
          ) : null}
          <TextField
            label={isTeam ? "Nama perwakilan tim" : "Nama lengkap"}
            required
            maxLength={100}
            value={form.contactName}
            onChange={(event) => update("contactName")(event.target.value)}
            error={errors.contactName}
            autoComplete="name"
            hint={isTeam ? "Orang yang dihubungi panitia; boleh salah satu pemain." : undefined}
          />
          <TextField
            label={isTeam ? "Email perwakilan" : "Email aktif"}
            type="email"
            required
            maxLength={254}
            value={form.email}
            onChange={(event) => update("email")(event.target.value)}
            error={errors.email}
            autoComplete="email"
            hint="Untuk informasi pembayaran dan tiket QR."
          />
          <TextField
            label={isTeam ? "Nomor WhatsApp perwakilan" : "Nomor WhatsApp aktif"}
            type="tel"
            inputMode="tel"
            required
            maxLength={25}
            value={form.whatsapp}
            onChange={(event) => update("whatsapp")(event.target.value)}
            error={errors.whatsapp}
            autoComplete="tel"
            placeholder="0812 3456 7890"
            hint="Untuk koordinasi panitia (technical meeting, perubahan jadwal)."
          />
          <fieldset className="reg-fieldset">
            <legend className="field-label">
              Asal delegasi <span className="field-required" aria-hidden="true">*</span>
            </legend>
            <div className="reg-choice-grid">
              {DELEGATIONS.map((option) => (
                <label key={option.value} className="reg-choice">
                  <input
                    type="radio"
                    name="delegationType"
                    aria-invalid={errors.delegationType ? true : undefined}
                    value={option.value}
                    checked={form.delegationType === option.value}
                    onChange={() => {
                      setForm((current) => ({ ...current, delegationType: option.value }));
                      setErrors((current) => ({ ...current, delegationType: undefined }));
                    }}
                  />
                  <span>
                    <strong>{option.label}</strong>
                    <small>{option.hint}</small>
                  </span>
                </label>
              ))}
            </div>
            {errors.delegationType ? <p className="field-error" role="alert">{errors.delegationType}</p> : null}
          </fieldset>
          <TextField
            label="Asal kampus / instansi"
            required
            maxLength={120}
            value={form.institution}
            onChange={(event) => update("institution")(event.target.value)}
            error={errors.institution}
            hint="Nama kampus, komunitas, atau tulis Umum."
            autoComplete="organization"
          />
          <div className="reg-actions">
            <Link className="text-link" href="/#categories">
              Batal
            </Link>
            <Button type="submit" variant="primary" icon={<ArrowRight aria-hidden="true" />}>
              Periksa data
            </Button>
          </div>
        </form>
      ) : null}

      {step === "review" ? (
        <form className="reg-panel" key="review" noValidate onSubmit={(event) => void submit(event)}>
          <h2 ref={headingRef} tabIndex={-1} className="reg-heading">
            Periksa sebelum kirim
          </h2>
          <dl className="reg-summary">
            <div>
              <dt>Kategori</dt>
              <dd>{category.title}</dd>
            </div>
            {isTeam ? (
              <>
                <div>
                  <dt>Nama tim</dt>
                  <dd>{form.teamName.trim()}</dd>
                </div>
                <div>
                  <dt>Pemain</dt>
                  <dd>{form.members.map((member) => member.trim()).join(" · ")}</dd>
                </div>
              </>
            ) : null}
            <div>
              <dt>{isTeam ? "Perwakilan" : "Nama"}</dt>
              <dd>{form.contactName.trim()}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{form.email.trim().toLowerCase()}</dd>
            </div>
            <div>
              <dt>WhatsApp</dt>
              <dd>{formatWhatsapp(normalizeWhatsapp(form.whatsapp) ?? "")}</dd>
            </div>
            <div>
              <dt>Delegasi</dt>
              <dd>
                {DELEGATIONS.find((option) => option.value === form.delegationType)?.label} · {form.institution.trim()}
              </dd>
            </div>
          </dl>
          <p className="field-hint">Rincian harga dan total bayar tampil di langkah Bayar setelah pendaftaran dikirim (dihitung server sesuai kategori dan asal delegasi). Data yang sudah dibayar tidak dapat diubah sendiri.</p>

          <div className="reg-requirement">
            <p>
              <strong>Syarat pendaftaran:</strong> follow Instagram{" "}
              {FOLLOW_ACCOUNTS.map((account, index) => (
                <span key={account.key}>
                  {index > 0 ? " dan " : ""}
                  <a className="text-link" href={account.url} target="_blank" rel="noopener noreferrer">
                    {account.handle}
                  </a>
                </span>
              ))}
              . Setelah mengirim pendaftaran, unggah screenshot follow kedua akun sebelum mengunggah bukti pembayaran.
            </p>
          </div>

          <label className={["reg-consent", errors.consent ? "is-invalid" : ""].filter(Boolean).join(" ")}>
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => {
                setConsent(event.target.checked);
                setErrors((current) => ({ ...current, consent: undefined }));
              }}
              aria-invalid={errors.consent ? true : undefined}
            />
            <span>
              {isTeam ? "Tim kami memenuhi" : "Saya memenuhi"} ketentuan kategori {category.title} dan setuju data di atas dipakai panitia untuk
              keperluan acara ini (verifikasi pembayaran, tiket, dan check-in).
            </span>
          </label>
          {errors.consent ? <p className="field-error" role="alert">{errors.consent}</p> : null}

          {submitError ? (
            <Alert tone={submitError.terminal ? "warning" : "danger"} title={submitError.title}>
              {submitError.message}
              {submitError.terminal ? (
                <>
                  {" "}
                  <Link className="text-link" href="/#categories">
                    Lihat kategori lain
                  </Link>
                </>
              ) : null}
            </Alert>
          ) : null}

          <div className="reg-actions">
            <Button variant="outline" icon={<ArrowLeft aria-hidden="true" />} onClick={() => goTo("data")} disabled={submitting}>
              Ubah data
            </Button>
            <Button type="submit" variant="primary" loading={submitting} loadingText="Mengirim…" disabled={submitError?.terminal}>
              Kirim pendaftaran
            </Button>
          </div>
        </form>
      ) : null}

      {step === "pay" && result ? (
        <section className="reg-panel reg-done" key="pay" aria-labelledby="reg-pay-title">
          <span className="reg-done-icon" aria-hidden="true">
            <Check />
          </span>
          <h2 id="reg-pay-title" ref={headingRef} tabIndex={-1} className="reg-heading">
            Pendaftaran kamu diterima.
          </h2>
          <p>Slot baru menjadi milikmu setelah bukti transfer diunggah, jadi selesaikan pembayaran secepatnya sebelum batas waktu.</p>
          <dl className="reg-summary">
            <div>
              <dt>Nomor registrasi</dt>
              <dd className="reg-ref">{result.publicRef}</dd>
            </div>
            <AmountRows ticketPriceIdr={result.ticketPriceIdr} adminFeeIdr={result.adminFeeIdr} />
            <div>
              <dt>Total bayar</dt>
              <dd>{formatRupiah(result.amountIdr)}</dd>
            </div>
          </dl>

          {status ? (
            status.status === "PENDING" ? (
              <PaymentSection
                data={status}
                onUpdated={(view) => {
                  setStatus(view);
                  if (view.latestProof?.status === "PENDING") goTo("done");
                }}
              />
            ) : null
          ) : statusError ? (
            <Alert tone="warning" title="Instruksi pembayaran belum bisa dimuat">
              {statusError} Buka halaman status untuk melanjutkan pembayaran.
            </Alert>
          ) : (
            <div className="reg-pay-loading" role="status">
              <span className="sr-only">Memuat instruksi pembayaran…</span>
              <Skeleton width="40%" height="1.5rem" />
              <Skeleton width="100%" height="10rem" />
            </div>
          )}

          <SaveReferenceBox publicRef={result.publicRef} />
          <div className="reg-actions">
            <Link className="text-link" href="/">
              Bayar nanti
            </Link>
            <Link className="button button-outline" href="/tiket">
              <Ticket aria-hidden="true" /> Buka halaman status
            </Link>
          </div>
        </section>
      ) : null}

      {step === "done" && result ? (
        <section className="reg-panel reg-done" key="done" aria-labelledby="reg-done-title">
          <span className="reg-done-icon" aria-hidden="true">
            <Check />
          </span>
          <h2 id="reg-done-title" ref={headingRef} tabIndex={-1} className="reg-heading">
            Bukti pembayaran terkirim.
          </h2>
          <p>Panitia akan mencocokkan bukti dengan mutasi. Slot kamu tetap ditahan selama verifikasi, dan hasilnya tampil di halaman status.</p>
          <dl className="reg-summary">
            <div>
              <dt>Nomor registrasi</dt>
              <dd className="reg-ref">{result.publicRef}</dd>
            </div>
            <div>
              <dt>Total bayar</dt>
              <dd>{formatRupiah(result.amountIdr)}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>Menunggu verifikasi panitia</dd>
            </div>
          </dl>
          <SaveReferenceBox publicRef={result.publicRef} />
          <div className="reg-actions">
            <Link className="text-link" href="/">
              Kembali ke beranda
            </Link>
            <Link className="button button-blue" href="/tiket">
              <Ticket aria-hidden="true" /> Lihat status pendaftaran
            </Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function SaveReferenceBox({ publicRef }: { publicRef: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="reg-link-box">
      <p className="field-label">Simpan nomor pendaftaran</p>
      <div className="reg-ref-row">
        <span className="reg-ref reg-ref-big">{publicRef}</span>
        <Button
          variant="outline"
          size="sm"
          icon={copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          onClick={() => {
            void navigator.clipboard.writeText(publicRef).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2000);
            });
          }}
        >
          {copied ? "Tersalin" : "Salin"}
        </Button>
      </div>
      <p className="field-hint">
        Untuk membuka lagi status, pembayaran, dan tiket QR: buka menu <strong>Tiket Saya</strong>, lalu masukkan nomor ini dan email pendaftar.
      </p>
      <p className="field-hint">
        Email konfirmasi berisi nomor ini sudah dikirim. Tidak ada di Kotak Masuk? Cek folder <strong>Spam</strong> atau <strong>Promosi</strong>, lalu
        tandai &ldquo;Bukan spam&rdquo; agar email tiket nanti masuk ke Kotak Masuk.
      </p>
    </div>
  );
}
