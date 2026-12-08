"use client";

import { formatWhatsapp, registrationLookupRequestSchema, type RegistrationStatusView } from "@hipmi/contracts";
import { MessageCircle, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Skeleton, StatusPill, type Tone } from "@/components/ui/feedback";
import { TextField } from "@/components/ui/field";
import type { ApiResult } from "@/lib/api";
import { TENTATIVE_NOTE, formatEventDay, formatEventHours, formatMeeting } from "@/lib/event-schedule";
import { formatRupiah } from "@/lib/format";
import { AmountRows } from "./amount-rows";
import { PaymentSection } from "./payment-section";
import { ACCESS_FRAGMENT, exchangeAccessToken, fetchMyRegistration, forgetRegistration, lookupRegistration } from "@/lib/registrations";
import { TicketCard } from "./ticket-card";
import { VenueLink } from "@/components/venue-link";

type State =
  | { kind: "loading" }
  | { kind: "ready"; data: RegistrationStatusView }
  | { kind: "none"; linkError?: string }
  | { kind: "error"; message: string };

const STATUS: Record<RegistrationStatusView["status"], { label: string; tone: Tone; help: string }> = {
  PENDING: { label: "Menunggu pembayaran", tone: "warning", help: "Slot kamu ditahan sampai batas waktu pembayaran." },
  NEEDS_REVIEW: { label: "Sedang ditinjau panitia", tone: "info", help: "Panitia sedang memeriksa pendaftaran ini." },
  CONFIRMED: { label: "Terkonfirmasi", tone: "success", help: "Pembayaran terverifikasi panitia. Tunjukkan tiket QR di bawah saat check-in." },
  EXPIRED: { label: "Reservasi kedaluwarsa", tone: "danger", help: "Batas waktu pembayaran terlewati dan slot sudah dilepas. Daftar ulang bila slot masih tersedia." },
  CANCELLED: { label: "Dibatalkan", tone: "danger", help: "Pendaftaran ini dibatalkan." }
};


function readFragmentToken(): string | null {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  return params.get(ACCESS_FRAGMENT);
}

export function TicketStatus() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [forgetting, setForgetting] = useState(false);
  // The load runs exactly once per mount, even when React re-runs effects (Strict Mode): the token is
  // read and removed from the URL once, and the same in-flight exchange is reused.
  const loadRef = useRef<{ fromLink: boolean; promise: Promise<ApiResult<RegistrationStatusView>> } | null>(null);

  useEffect(() => {
    let active = true;
    if (!loadRef.current) {
      const token = readFragmentToken();
      if (token) {
        // Remove the secret from the address bar/history right away; the cookie carries access from now on.
        window.history.replaceState(null, "", window.location.pathname);
        loadRef.current = { fromLink: true, promise: exchangeAccessToken(token) };
      } else {
        loadRef.current = { fromLink: false, promise: fetchMyRegistration() };
      }
    }
    const { fromLink, promise } = loadRef.current;
    void promise.then((result) => {
      if (!active) return;
      if (result.ok) setState({ kind: "ready", data: result.data });
      else if (result.status === 401) setState(fromLink ? { kind: "none", linkError: "Tautan status tidak valid atau sudah tidak berlaku." } : { kind: "none" });
      else setState({ kind: "error", message: result.message });
    });
    // A private link opened while this page is already showing only changes the URL hash (no reload).
    const onHashChange = () => {
      const token = readFragmentToken();
      if (!token) return;
      window.history.replaceState(null, "", window.location.pathname);
      setState({ kind: "loading" });
      void exchangeAccessToken(token).then((result) => {
        if (!active) return;
        if (result.ok) setState({ kind: "ready", data: result.data });
        else if (result.status === 401) setState({ kind: "none", linkError: "Tautan status tidak valid atau sudah tidak berlaku." });
        else setState({ kind: "error", message: result.message });
      });
    };
    window.addEventListener("hashchange", onHashChange);
    return () => {
      active = false;
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  if (state.kind === "loading") {
    return (
      <div className="ticket-card" role="status">
        <span className="sr-only">Memuat status pendaftaran…</span>
        <Skeleton width="40%" height="1.5rem" />
        <Skeleton width="100%" height="9rem" />
      </div>
    );
  }

  if (state.kind === "none" || state.kind === "error") {
    return (
      <div className="ticket-empty">
        {state.kind === "error" ? <Alert tone="danger" title="Status tidak dapat dimuat">{state.message}</Alert> : null}
        {state.kind === "none" && state.linkError ? <Alert tone="danger" title="Tautan tidak valid">{state.linkError}</Alert> : null}
        <LookupForm onFound={(data) => setState({ kind: "ready", data })} />
        <p className="ticket-lookup-note">
          Belum mendaftar?{" "}
          <Link className="text-link" href="/#categories">
            Daftar sekarang
          </Link>
        </p>
      </div>
    );
  }

  const { data } = state;
  const status = STATUS[data.status];
  const isTeam = data.category.type === "TOURNAMENT";

  return (
    <div className="ticket-card">
      <div className="ticket-head">
        <div>
          <p className="eyebrow">{data.event.title}</p>
          <p className="ticket-ref">{data.publicRef}</p>
        </div>
        <StatusPill tone={status.tone}>{status.label}</StatusPill>
      </div>
      <p className="ticket-help">{status.help}</p>

      {data.status === "CONFIRMED" && data.ticket?.status === "ISSUED" ? <TicketCard /> : null}

      {data.whatsappGroupUrl ? (
        <a className="wa-group-card" href={data.whatsappGroupUrl} target="_blank" rel="noopener noreferrer">
          <MessageCircle aria-hidden="true" />
          <span>
            <strong>Gabung grup WhatsApp peserta</strong>
            <small>Info teknis, jadwal, dan pengumuman panitia dibagikan di grup ini.</small>
          </span>
          <span className="sr-only"> (buka WhatsApp di tab baru)</span>
        </a>
      ) : null}

      <dl className="reg-summary">
        <div>
          <dt>Jadwal acara</dt>
          <dd>
            {data.event.schedule.startsAt ? `${formatEventDay(data.event.schedule.startsAt)} · ${formatEventHours(data.event.schedule)}` : "TBA"}
            <span className="ticket-sub">Venue: <VenueLink schedule={data.event.schedule} address /></span>
            <span className="ticket-sub">Technical meeting: {formatMeeting(data.event.schedule)}</span>
            {data.event.schedule.startsAt && !data.event.schedule.confirmed ? <span className="ticket-sub">{TENTATIVE_NOTE}</span> : null}
          </dd>
        </div>
        <div>
          <dt>Kategori</dt>
          <dd>{data.category.title}</dd>
        </div>
        {isTeam && data.teamName ? (
          <div>
            <dt>Tim</dt>
            <dd>
              {data.teamName}
              {data.members.length ? <span className="ticket-sub">{data.members.join(" · ")}</span> : null}
            </dd>
          </div>
        ) : null}
        <div>
          <dt>{isTeam ? "Perwakilan" : "Nama"}</dt>
          <dd>{data.contactName}</dd>
        </div>
        <div>
          <dt>Email</dt>
          <dd>{data.email}</dd>
        </div>
        {data.whatsapp ? (
          <div>
            <dt>WhatsApp</dt>
            <dd>{formatWhatsapp(data.whatsapp)}</dd>
          </div>
        ) : null}
        <div>
          <dt>Delegasi</dt>
          <dd>
            {data.delegationType === "HIPMI_PT" ? "Anggota HIPMI PT UNJ" : "Eksternal"}
            {data.institution ? ` · ${data.institution}` : ""}
          </dd>
        </div>
        <AmountRows ticketPriceIdr={data.ticketPriceIdr} adminFeeIdr={data.adminFeeIdr} />
        <div className="reg-summary-total">
          <dt>Total bayar</dt>
          <dd>{formatRupiah(data.amountIdr)}</dd>
        </div>
      </dl>

      {data.status === "PENDING" ? <PaymentSection data={data} onUpdated={(view) => setState({ kind: "ready", data: view })} /> : null}

      <div className="reg-actions">
        <Link className="text-link" href="/">
          Kembali ke beranda
        </Link>
        <Button
          variant="outline"
          loading={forgetting}
          loadingText="Menghapus…"
          onClick={() => {
            setForgetting(true);
            void forgetRegistration().then(() => {
              setForgetting(false);
              setState({ kind: "none" });
            });
          }}
        >
          Hapus akses di perangkat ini
        </Button>
      </div>
    </div>
  );
}

/** Registration number + email: opens the status on this device without copying any link. */
function LookupForm({ onFound }: { onFound: (data: RegistrationStatusView) => void }) {
  const [publicRef, setPublicRef] = useState("");
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<{ publicRef?: string; email?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = registrationLookupRequestSchema.safeParse({ publicRef, email });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) next[issue.path[0] as "publicRef" | "email"] ??= issue.message;
      setErrors(next);
      return;
    }
    setBusy(true);
    setErrors({});
    const result = await lookupRegistration({ publicRef, email });
    setBusy(false);
    if (result.ok) {
      onFound(result.data);
      return;
    }
    setErrors({
      form:
        result.status === 429 && result.retryAfterSeconds
          ? `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil(result.retryAfterSeconds / 60)} menit.`
          : result.message
    });
  }

  return (
    <form className="ticket-lookup" onSubmit={(event) => void submit(event)} noValidate>
      <h2 className="reg-heading">Cek pendaftaran &amp; tiket</h2>
      <p className="field-hint">Masukkan nomor pendaftaran (tertera setelah mendaftar) dan email yang dipakai saat mendaftar.</p>
      <TextField
        label="Nomor pendaftaran"
        required
        placeholder="REG-XXXXXXXX"
        maxLength={12}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        value={publicRef}
        onChange={(event) => {
          setPublicRef(event.target.value.toUpperCase());
          setErrors({});
        }}
        error={errors.publicRef}
      />
      <TextField
        label="Email pendaftar"
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          setErrors({});
        }}
        error={errors.email}
      />
      {errors.form ? (
        <p className="form-error" role="alert">
          {errors.form}
        </p>
      ) : null}
      <Button type="submit" variant="primary" loading={busy} loadingText="Mencari…" icon={<Search aria-hidden="true" />}>
        Lihat pendaftaran
      </Button>
    </form>
  );
}
