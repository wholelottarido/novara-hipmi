"use client";

import type { AdminCategoryView, AdminEventSettingsView, EventStatusName, RegistrationState } from "@hipmi/contracts";
import { isGoogleMapsUrl } from "@hipmi/contracts";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert, Skeleton, StatusPill, type Tone } from "@/components/ui/feedback";
import { TextAreaField, TextField } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { fetchEventSettings, formatRupiah, fromWib, toWib, updateCategory, updateEventExtras, updateEventSchedule, updateEventStatus } from "@/lib/admin-event-settings";
import { formatEventDay, formatEventHours } from "@/lib/event-schedule";

type State = { kind: "loading" } | { kind: "ready"; data: AdminEventSettingsView } | { kind: "error"; status: number; message: string };

export const STATE_LABEL: Record<RegistrationState, { label: string; tone: Tone }> = {
  open: { label: "Pendaftaran dibuka", tone: "success" },
  full: { label: "Slot penuh", tone: "warning" },
  closed: { label: "Pendaftaran ditutup", tone: "danger" },
  upcoming: { label: "Belum dipublikasikan", tone: "neutral" }
};

const EVENT_STATUS: Record<EventStatusName, { label: string; tone: Tone; help: string }> = {
  DRAFT: {
    label: "Draft",
    tone: "neutral",
    help: "Belum tampil ke publik. Kartu di halaman depan masih menampilkan TBA dan formulir pendaftaran tertutup."
  },
  PUBLISHED: {
    label: "Dipublikasikan",
    tone: "success",
    help: "Harga, kuota dan status pendaftaran tampil di halaman depan. Kategori yang dibuka menerima pendaftaran."
  },
  CLOSED: {
    label: "Ditutup",
    tone: "danger",
    help: "Seluruh pendaftaran ditutup. Halaman depan tetap menampilkan informasi kategori dengan status ditutup."
  }
};

const STATUS_ACTIONS: Record<EventStatusName, Array<{ to: EventStatusName; label: string; variant: "primary" | "outline"; confirm: string }>> = {
  DRAFT: [{ to: "PUBLISHED", label: "Publikasikan acara", variant: "primary", confirm: "Harga, kuota dan status pendaftaran akan tampil di halaman depan. Kategori yang dibuka mulai menerima pendaftaran." }],
  PUBLISHED: [
    { to: "CLOSED", label: "Tutup semua pendaftaran", variant: "primary", confirm: "Semua kategori berhenti menerima pendaftaran. Pendaftaran dan pembayaran yang sudah masuk tetap diproses." },
    { to: "DRAFT", label: "Kembalikan ke draft", variant: "outline", confirm: "Informasi kategori disembunyikan lagi dari halaman depan (kembali TBA) dan pendaftaran tertutup." }
  ],
  CLOSED: [{ to: "PUBLISHED", label: "Buka kembali", variant: "primary", confirm: "Kategori yang dibuka dan masih punya slot kembali menerima pendaftaran." }]
};

export function EventSettingsPanel({ csrfToken }: { csrfToken: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState<{ tone: "success" | "warning" | "danger"; title: string; message?: string } | null>(null);
  const [pendingStatus, setPendingStatus] = useState<(typeof STATUS_ACTIONS)[EventStatusName][number] | null>(null);
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchEventSettings(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setState(result.ok ? { kind: "ready", data: result.data } : { kind: "error", status: result.status, message: result.message });
    });
    return () => controller.abort();
  }, [reloadKey]);

  const reload = () => setReloadKey((value) => value + 1);

  if (state.kind === "loading") {
    return (
      <div className="admin-stack" role="status">
        <span className="sr-only">Memuat pengaturan acara…</span>
        <Skeleton width="100%" height="8rem" />
        <Skeleton width="100%" height="24rem" />
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div className="admin-panel">
        <Alert tone="danger" title={state.status === 403 ? "Akses ditolak" : "Pengaturan acara tidak dapat dimuat"}>
          {state.message}
        </Alert>
        {state.status !== 403 && state.status !== 404 ? (
          <Button variant="primary" onClick={reload}>
            Coba lagi
          </Button>
        ) : null}
      </div>
    );
  }

  const { data } = state;
  const status = EVENT_STATUS[data.event.status];

  async function confirmStatus() {
    if (!pendingStatus) return;
    setStatusSaving(true);
    setStatusError(null);
    const result = await updateEventStatus(pendingStatus.to, data.event.updatedAt, csrfToken);
    setStatusSaving(false);
    if (result.ok) {
      setPendingStatus(null);
      setState({ kind: "ready", data: result.data });
      setNotice({ tone: "success", title: `Status acara: ${EVENT_STATUS[result.data.event.status].label}`, message: EVENT_STATUS[result.data.event.status].help });
      return;
    }
    if (result.code === "VERSION_CONFLICT") {
      setPendingStatus(null);
      setNotice({ tone: "warning", title: "Data sudah berubah", message: result.message });
      reload();
      return;
    }
    setStatusError(result.message);
  }

  return (
    <div className="admin-stack settings-stack">
      {notice ? (
        <Alert tone={notice.tone} title={notice.title}>
          {notice.message}
        </Alert>
      ) : null}

      <section className="admin-panel" aria-labelledby="event-status-title">
        <div className="payment-mode-head">
          <div>
            <p className="eyebrow">{data.event.title}</p>
            <h2 id="event-status-title" className="payment-mode-title">Status acara</h2>
          </div>
          <StatusPill tone={status.tone}>{status.label}</StatusPill>
        </div>
        <p className="settings-help">{status.help}</p>
        <div className="settings-actions">
          <Link className="text-link settings-preview-link" href="/#categories" target="_blank" rel="noreferrer">
            Lihat kartu di halaman depan <ExternalLink aria-hidden="true" />
          </Link>
          <div className="settings-action-buttons">
            {STATUS_ACTIONS[data.event.status].map((action) => (
              <Button
                key={action.to}
                variant={action.variant}
                onClick={() => {
                  setStatusError(null);
                  setPendingStatus(action);
                }}
              >
                {action.label}
              </Button>
            ))}
          </div>
        </div>
      </section>

      <ScheduleEditor
        event={data.event}
        csrfToken={csrfToken}
        onSaved={(saved) => {
          setState({ kind: "ready", data: saved });
          setNotice({ tone: "success", title: "Nama & jadwal acara disimpan", message: "Halaman depan, tiket dan email berikutnya langsung memakai data ini." });
        }}
        onConflict={(message) => {
          setNotice({ tone: "warning", title: "Data sudah berubah", message });
          reload();
        }}
      />

      <ExtrasEditor
        event={data.event}
        csrfToken={csrfToken}
        onSaved={(saved) => {
          setState({ kind: "ready", data: saved });
          setNotice({ tone: "success", title: "Benefit & prizepool disimpan", message: "Kartu kedua kategori di halaman depan langsung memakai data ini." });
        }}
        onConflict={(message) => {
          setNotice({ tone: "warning", title: "Data sudah berubah", message });
          reload();
        }}
      />

      {data.categories.map((category) => (
        <CategoryEditor
          key={category.id}
          category={category}
          eventStatus={data.event.status}
          csrfToken={csrfToken}
          onSaved={(saved) => {
            setState({ kind: "ready", data: { ...data, categories: data.categories.map((item) => (item.id === saved.id ? saved : item)) } });
            setNotice({ tone: "success", title: `${saved.title} disimpan`, message: "Kartu di halaman depan langsung memakai data ini." });
          }}
          onConflict={(message) => {
            setNotice({ tone: "warning", title: "Data sudah berubah", message });
            reload();
          }}
        />
      ))}

      <Dialog
        open={pendingStatus !== null}
        onClose={() => {
          if (!statusSaving) setPendingStatus(null);
        }}
        title={pendingStatus ? `${pendingStatus.label}?` : ""}
        description={pendingStatus?.confirm}
        footer={
          <>
            <Button variant="outline" onClick={() => setPendingStatus(null)} disabled={statusSaving}>
              Batal
            </Button>
            <Button variant="primary" loading={statusSaving} loadingText="Menyimpan…" onClick={() => void confirmStatus()}>
              {pendingStatus?.label ?? "Simpan"}
            </Button>
          </>
        }
      >
        {statusError ? <Alert tone="danger">{statusError}</Alert> : null}
      </Dialog>
    </div>
  );
}

type Draft = {
  title: string;
  description: string;
  price: string;
  memberPrice: string;
  quota: string;
  teamSize: string;
  active: boolean;
};

const toDraft = (category: AdminCategoryView): Draft => ({
  title: category.title,
  description: category.description,
  price: category.priceIdr ? String(category.priceIdr) : "",
  memberPrice: category.memberPriceIdr ? String(category.memberPriceIdr) : "",
  quota: category.quota ? String(category.quota) : "",
  teamSize: category.teamSize ? String(category.teamSize) : "",
  active: category.active
});

const digits = (value: string) => value.replace(/\D/g, "");

function CategoryEditor({
  category,
  eventStatus,
  csrfToken,
  onSaved,
  onConflict
}: {
  category: AdminCategoryView;
  eventStatus: EventStatusName;
  csrfToken: string;
  onSaved: (category: AdminCategoryView) => void;
  onConflict: (message: string) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(category));
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [syncedAt, setSyncedAt] = useState(category.updatedAt);
  // Saved or reloaded on the server: adopt the new values in place (no remount, so keyboard focus stays).
  if (category.updatedAt !== syncedAt) {
    setSyncedAt(category.updatedAt);
    setDraft(toDraft(category));
    setErrors({});
    setFormError(null);
  }
  const isTournament = category.type === "TOURNAMENT";
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(category));
  const price = Number(draft.price || 0);
  const quota = Number(draft.quota || 0);
  const availability = STATE_LABEL[category.state];
  const fillPercent = category.quota > 0 ? Math.min(100, Math.round((category.used / category.quota) * 100)) : 0;
  const unit = isTournament ? "tim" : "peserta";

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key === "price" ? "priceIdr" : key === "memberPrice" ? "memberPriceIdr" : key]: undefined }));
    setFormError(null);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    const local: Record<string, string> = {};
    if (draft.title.trim().length < 3) local.title = "Judul minimal 3 karakter.";
    if (isTournament && (Number(draft.teamSize) < 2 || Number(draft.teamSize) > 10)) local.teamSize = "Isi 2–10 pemain per tim.";
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }
    setSaving(true);
    const result = await updateCategory(
      category.id,
      {
        title: draft.title,
        description: draft.description,
        priceIdr: price,
        memberPriceIdr: draft.memberPrice ? Number(draft.memberPrice) : null,
        quota,
        teamSize: isTournament ? Number(draft.teamSize) : null,
        active: draft.active,
        expectedUpdatedAt: category.updatedAt
      },
      csrfToken
    );
    setSaving(false);
    if (result.ok) {
      onSaved(result.data);
      return;
    }
    if (result.code === "VERSION_CONFLICT") {
      onConflict(result.message);
      return;
    }
    const fields = result.fieldErrors ?? {};
    setErrors(Object.fromEntries(Object.entries(fields).map(([key, messages]) => [key, messages[0]])));
    setFormError(result.message);
  }

  return (
    <form className="admin-panel category-editor" onSubmit={(event) => void submit(event)} noValidate aria-labelledby={`category-${category.id}`}>
      <div className="payment-mode-head">
        <div>
          <p className="eyebrow">{isTournament ? "Kompetitif · per tim" : "Sosial · per individu"}</p>
          <h2 id={`category-${category.id}`} className="payment-mode-title">{category.title}</h2>
        </div>
        <StatusPill tone={availability.tone}>{availability.label}</StatusPill>
      </div>

      <div className="slot-meter" aria-label={`Slot terisi ${category.used} dari ${category.quota} ${unit}`}>
        <div className="slot-meter-numbers">
          <span>
            <strong>{category.used}</strong> {category.quota > 0 ? `/ ${category.quota} ${unit} terisi` : `${unit} terisi`}
          </span>
          <span>{category.quota > 0 ? `Sisa ${category.remaining}` : "Kuota belum diisi"}</span>
        </div>
        <div className="slot-meter-track" aria-hidden="true">
          <span style={{ width: `${fillPercent}%` }} />
        </div>
      </div>

      <Switch
        checked={draft.active}
        onChange={(value) => set("active", value)}
        label={draft.active ? "Pendaftaran kategori ini dibuka" : "Pendaftaran kategori ini ditutup"}
        description={
          eventStatus === "DRAFT"
            ? "Berlaku setelah acara dipublikasikan. Saat slot habis, status otomatis menjadi penuh."
            : "Tutup kapan saja, misalnya saat slot sudah penuh. Saat slot habis, status otomatis menjadi penuh."
        }
      />

      <div className="settings-grid">
        <TextField label="Judul kategori" required maxLength={60} value={draft.title} onChange={(event) => set("title", event.target.value)} error={errors.title} />
        <TextField
          label={`Harga eksternal / umum (${isTournament ? "per tim" : "per orang"})`}
          inputMode="numeric"
          value={draft.price}
          onChange={(event) => set("price", digits(event.target.value).slice(0, 9))}
          hint={price > 0 ? `${formatRupiah(price)} · tampil di halaman publik.` : "Rupiah, tanpa titik. Kosong = TBA."}
          error={errors.priceIdr}
        />
        <TextField
          label={`Harga anggota HIPMI PT UNJ (${isTournament ? "per tim" : "per orang"})`}
          inputMode="numeric"
          value={draft.memberPrice}
          onChange={(event) => set("memberPrice", digits(event.target.value).slice(0, 9))}
          hint={
            Number(draft.memberPrice || 0) > 0
              ? `${formatRupiah(Number(draft.memberPrice))} · tidak tampil di halaman publik; hanya ditagihkan ke pendaftar yang memilih Anggota HIPMI PT UNJ.`
              : "Kosong = sama dengan harga eksternal. Tidak pernah tampil di halaman publik."
          }
          error={errors.memberPriceIdr}
        />
        <TextField
          label={`Kuota (${unit})`}
          inputMode="numeric"
          value={draft.quota}
          onChange={(event) => set("quota", digits(event.target.value).slice(0, 5))}
          hint={category.used > 0 ? `Minimal ${category.used} (sudah terisi).` : "Kosong = TBA."}
          error={errors.quota}
        />
        {isTournament ? (
          <TextField
            label="Pemain per tim"
            inputMode="numeric"
            value={draft.teamSize}
            onChange={(event) => set("teamSize", digits(event.target.value).slice(0, 2))}
            hint="2–10 pemain."
            error={errors.teamSize}
          />
        ) : null}
      </div>

      <TextAreaField
        label="Deskripsi & ketentuan singkat"
        maxLength={280}
        rows={3}
        value={draft.description}
        onChange={(event) => set("description", event.target.value)}
        hint={`${draft.description.length}/280 · tampil di kartu halaman depan.`}
        error={errors.description}
      />

      {dirty && category.used > 0 && (price !== category.priceIdr || Number(draft.memberPrice || 0) !== (category.memberPriceIdr ?? 0)) ? (
        <Alert tone="info">Peserta yang sudah mendaftar tetap membayar harga saat mereka mendaftar.</Alert>
      ) : null}
      {formError ? <Alert tone="danger">{formError}</Alert> : null}

      <div className="settings-footer">
        <span className={["settings-dirty", dirty ? "is-dirty" : ""].filter(Boolean).join(" ")} aria-live="polite">
          {dirty ? "Ada perubahan yang belum disimpan" : `Tersimpan · ${new Date(category.updatedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" })} WIB`}
        </span>
        <div className="settings-action-buttons">
          <Button variant="outline" disabled={!dirty || saving} onClick={() => { setDraft(toDraft(category)); setErrors({}); setFormError(null); }}>
            Batalkan
          </Button>
          <Button variant="primary" type="submit" disabled={!dirty} loading={saving} loadingText="Menyimpan…">
            Simpan {category.title}
          </Button>
        </div>
      </div>
    </form>
  );
}

type ExtrasDraft = { benefits: Array<{ label: string; quantity: string }>; prize: string; adminFee: string; groupTournament: string; groupFun: string };

const toExtrasDraft = (event: AdminEventSettingsView["event"]): ExtrasDraft => ({
  benefits: event.benefits.map((benefit) => ({ label: benefit.label, quantity: String(benefit.quantity) })),
  prize: event.tournamentPrize,
  adminFee: event.adminFeeIdr > 0 ? String(event.adminFeeIdr) : "",
  groupTournament: event.whatsappGroups.TOURNAMENT,
  groupFun: event.whatsappGroups.FUN_MATCH
});

/** One benefit list for both categories + the Mini Tournament-only prize pool (OWN-1207-2). */
function ExtrasEditor({
  event,
  csrfToken,
  onSaved,
  onConflict
}: {
  event: AdminEventSettingsView["event"];
  csrfToken: string;
  onSaved: (view: AdminEventSettingsView) => void;
  onConflict: (message: string) => void;
}) {
  const [draft, setDraft] = useState<ExtrasDraft>(() => toExtrasDraft(event));
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [syncedAt, setSyncedAt] = useState(event.updatedAt);
  if (event.updatedAt !== syncedAt) {
    setSyncedAt(event.updatedAt);
    setDraft(toExtrasDraft(event));
    setErrors({});
    setFormError(null);
  }
  const dirty = JSON.stringify(draft) !== JSON.stringify(toExtrasDraft(event));

  const setBenefits = (benefits: ExtrasDraft["benefits"]) => {
    setDraft((current) => ({ ...current, benefits }));
    setErrors({});
    setFormError(null);
  };

  async function submit(formEvent: FormEvent) {
    formEvent.preventDefault();
    const local: Record<string, string> = {};
    draft.benefits.forEach((benefit, index) => {
      if (benefit.label.trim().length < 2) local[`benefits.${index}.label`] = "Minimal 2 karakter.";
    });
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }
    setSaving(true);
    const result = await updateEventExtras(
      {
        benefits: draft.benefits.map((benefit) => ({ label: benefit.label, quantity: Math.max(1, Number(benefit.quantity || 1)) })),
        tournamentPrize: draft.prize,
        adminFeeIdr: Number(draft.adminFee || 0),
        whatsappGroups: { TOURNAMENT: draft.groupTournament.trim(), FUN_MATCH: draft.groupFun.trim() },
        expectedUpdatedAt: event.updatedAt
      },
      csrfToken
    );
    setSaving(false);
    if (result.ok) {
      onSaved(result.data);
      return;
    }
    if (result.code === "VERSION_CONFLICT") {
      onConflict(result.message);
      return;
    }
    const fields = result.fieldErrors ?? {};
    setErrors(Object.fromEntries(Object.entries(fields).map(([key, messages]) => [key, messages[0]])));
    setFormError(result.message);
  }

  return (
    <form className="admin-panel category-editor" onSubmit={(formEvent) => void submit(formEvent)} noValidate aria-labelledby="extras-title">
      <div className="payment-mode-head">
        <div>
          <p className="eyebrow">Berlaku untuk semua kategori</p>
          <h2 id="extras-title" className="payment-mode-title">Benefit, prizepool, biaya & grup WA</h2>
        </div>
      </div>

      <fieldset className="benefit-editor">
        <legend className="field-label">Benefit peserta</legend>
        <p className="settings-help">Tampil di kartu Mini Tournament dan Fun Match. Kosongkan bila belum diumumkan.</p>
        {draft.benefits.map((benefit, index) => (
          <div className="benefit-row" key={index}>
            <TextField
              label={`Benefit ${index + 1}`}
              maxLength={80}
              value={benefit.label}
              onChange={(changeEvent) => setBenefits(draft.benefits.map((item, i) => (i === index ? { ...item, label: changeEvent.target.value } : item)))}
              error={errors[`benefits.${index}.label`]}
            />
            <TextField
              label="Jumlah"
              inputMode="numeric"
              className="benefit-qty"
              value={benefit.quantity}
              onChange={(changeEvent) => setBenefits(draft.benefits.map((item, i) => (i === index ? { ...item, quantity: digits(changeEvent.target.value).slice(0, 3) } : item)))}
            />
            <button type="button" className="benefit-remove" aria-label={`Hapus benefit ${index + 1}`} onClick={() => setBenefits(draft.benefits.filter((_, i) => i !== index))}>
              <Trash2 aria-hidden="true" />
            </button>
          </div>
        ))}
        {draft.benefits.length < 10 ? (
          <Button variant="outline" size="sm" icon={<Plus aria-hidden="true" />} onClick={() => setBenefits([...draft.benefits, { label: "", quantity: "1" }])}>
            Tambah benefit
          </Button>
        ) : null}
      </fieldset>

      <TextField
        label="Prizepool Mini Tournament"
        maxLength={120}
        value={draft.prize}
        onChange={(changeEvent) => {
          setDraft((current) => ({ ...current, prize: changeEvent.target.value }));
          setErrors((current) => ({ ...current, tournamentPrize: undefined }));
          setFormError(null);
        }}
        hint="Hanya tampil di kartu Mini Tournament. Contoh: Rp1.500.000 + medali. Kosong = tidak ditampilkan."
        error={errors.tournamentPrize}
      />

      <TextField
        label="Biaya admin (per pendaftaran)"
        inputMode="numeric"
        value={draft.adminFee}
        onChange={(changeEvent) => {
          setDraft((current) => ({ ...current, adminFee: digits(changeEvent.target.value).slice(0, 7) }));
          setErrors((current) => ({ ...current, adminFeeIdr: undefined }));
          setFormError(null);
        }}
        hint={
          Number(draft.adminFee || 0) > 0
            ? `${formatRupiah(Number(draft.adminFee))} ditambahkan ke harga tiket di halaman pembayaran. Pendaftar sebelumnya tidak berubah.`
            : "Rupiah, tanpa titik. Kosong = tanpa biaya admin. Hanya tampil saat pembayaran, bukan di kartu harga."
        }
        error={errors.adminFeeIdr}
      />

      <fieldset className="benefit-editor">
        <legend className="field-label">Link grup WhatsApp peserta</legend>
        <p className="settings-help">Hanya tampil di halaman tiket dan email tiket peserta yang pembayarannya sudah diverifikasi. Tidak tampil di halaman publik.</p>
        {(
          [
            ["groupTournament", "Grup Mini Tournament", "whatsappGroups.TOURNAMENT"],
            ["groupFun", "Grup Fun Match", "whatsappGroups.FUN_MATCH"]
          ] as const
        ).map(([key, label, errorKey]) => (
          <TextField
            key={key}
            label={label}
            type="url"
            inputMode="url"
            maxLength={200}
            placeholder="https://chat.whatsapp.com/…"
            value={draft[key]}
            onChange={(changeEvent) => {
              const value = changeEvent.target.value;
              setDraft((current) => ({ ...current, [key]: value }));
              setErrors((current) => ({ ...current, [errorKey]: undefined }));
              setFormError(null);
            }}
            error={errors[errorKey]}
            hint="Kosong = belum ada grup."
          />
        ))}
      </fieldset>

      {formError ? <Alert tone="danger">{formError}</Alert> : null}

      <div className="settings-footer">
        <span className={["settings-dirty", dirty ? "is-dirty" : ""].filter(Boolean).join(" ")} aria-live="polite">
          {dirty ? "Ada perubahan yang belum disimpan" : "Tersimpan"}
        </span>
        <div className="settings-action-buttons">
          <Button variant="outline" disabled={!dirty || saving} onClick={() => { setDraft(toExtrasDraft(event)); setErrors({}); setFormError(null); }}>
            Batalkan
          </Button>
          <Button variant="primary" type="submit" disabled={!dirty} loading={saving} loadingText="Menyimpan…">
            Simpan perubahan
          </Button>
        </div>
      </div>
    </form>
  );
}

type ScheduleDraft = { title: string; date: string; start: string; end: string; venue: string; venueAddress: string; venueMapsUrl: string; meetingDate: string; meetingTime: string; confirmed: boolean };

const toScheduleDraft = (event: AdminEventSettingsView["event"]): ScheduleDraft => {
  const start = toWib(event.schedule.startsAt);
  const meeting = toWib(event.schedule.technicalMeetingAt);
  return {
    title: event.title,
    date: start.date,
    start: start.time,
    end: toWib(event.schedule.endsAt).time,
    venue: event.schedule.venue ?? "",
    venueAddress: event.schedule.venueAddress ?? "",
    venueMapsUrl: event.schedule.venueMapsUrl ?? "",
    meetingDate: meeting.date,
    meetingTime: meeting.time,
    confirmed: event.schedule.confirmed
  };
};

/** Event date/time/venue. Until "final", every public surface labels the date as subject to change. */
function ScheduleEditor({
  event,
  csrfToken,
  onSaved,
  onConflict
}: {
  event: AdminEventSettingsView["event"];
  csrfToken: string;
  onSaved: (view: AdminEventSettingsView) => void;
  onConflict: (message: string) => void;
}) {
  const [draft, setDraft] = useState<ScheduleDraft>(() => toScheduleDraft(event));
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [syncedAt, setSyncedAt] = useState(event.updatedAt);
  if (event.updatedAt !== syncedAt) {
    setSyncedAt(event.updatedAt);
    setDraft(toScheduleDraft(event));
    setErrors({});
    setFormError(null);
  }
  const dirty = JSON.stringify(draft) !== JSON.stringify(toScheduleDraft(event));
  const set = <K extends keyof ScheduleDraft>(key: K, value: ScheduleDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors({});
    setFormError(null);
  };
  const preview = event.schedule.startsAt ? `${formatEventDay(event.schedule.startsAt)} · ${formatEventHours(event.schedule)}` : "Tanggal TBA";

  async function submit(formEvent: FormEvent) {
    formEvent.preventDefault();
    const local: Record<string, string> = {};
    if (draft.title.trim().length < 3) local.title = "Nama acara minimal 3 karakter.";
    if (Boolean(draft.date) !== Boolean(draft.start)) local[draft.date ? "start" : "date"] = "Isi tanggal dan jam mulai, atau kosongkan keduanya.";
    if (draft.end && !draft.date) local.end = "Isi tanggal & jam mulai terlebih dahulu.";
    if (draft.end && draft.start && draft.end <= draft.start) local.end = "Jam selesai harus setelah jam mulai.";
    if (Boolean(draft.meetingDate) !== Boolean(draft.meetingTime)) local.meetingDate = "Isi tanggal dan jam technical meeting, atau kosongkan keduanya.";
    if (draft.venueMapsUrl.trim() && !isGoogleMapsUrl(draft.venueMapsUrl.trim())) local.venueMapsUrl = "Gunakan link Google Maps (https://maps.app.goo.gl/... atau https://www.google.com/maps/...).";
    if (draft.confirmed && !draft.date) local.confirmed = "Jadwal final wajib punya tanggal & jam mulai.";
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }
    setSaving(true);
    const result = await updateEventSchedule(
      {
        title: draft.title,
        startsAt: fromWib(draft.date, draft.start),
        endsAt: fromWib(draft.date, draft.end),
        venue: draft.venue,
        venueAddress: draft.venueAddress,
        venueMapsUrl: draft.venueMapsUrl.trim(),
        technicalMeetingAt: fromWib(draft.meetingDate, draft.meetingTime),
        confirmed: draft.confirmed,
        expectedUpdatedAt: event.updatedAt
      },
      csrfToken
    );
    setSaving(false);
    if (result.ok) {
      onSaved(result.data);
      return;
    }
    if (result.code === "VERSION_CONFLICT") {
      onConflict(result.message);
      return;
    }
    const fields = result.fieldErrors ?? {};
    const map: Record<string, string> = { startsAt: "start", endsAt: "end", technicalMeetingAt: "meetingDate" };
    setErrors(Object.fromEntries(Object.entries(fields).map(([key, messages]) => [map[key] ?? key, messages[0]])));
    setFormError(result.message);
  }

  return (
    <form className="admin-panel category-editor" onSubmit={(formEvent) => void submit(formEvent)} noValidate aria-labelledby="schedule-title">
      <div className="payment-mode-head">
        <div>
          <p className="eyebrow">{preview}</p>
          <h2 id="schedule-title" className="payment-mode-title">Nama & jadwal acara</h2>
        </div>
        <StatusPill tone={event.schedule.confirmed ? "success" : "warning"}>{event.schedule.confirmed ? "Final" : event.schedule.startsAt ? "Dapat berubah" : "TBA"}</StatusPill>
      </div>
      <p className="settings-help">Dipakai di halaman depan (countdown), tiket, Tiket Saya dan email (konfirmasi, tiket QR, undangan tamu). Semua waktu dalam WIB.</p>

      <TextField
        label="Nama acara"
        required
        maxLength={80}
        value={draft.title}
        onChange={(changeEvent) => set("title", changeEvent.target.value)}
        error={errors.title}
        hint="Tampil di tiket, email dan halaman pendaftaran. Email yang sudah terkirim tidak berubah."
      />

      <div className="settings-grid">
        <TextField label="Tanggal acara" type="date" value={draft.date} onChange={(changeEvent) => set("date", changeEvent.target.value)} error={errors.date} hint="Kosong = TBA." />
        <TextField label="Jam mulai (WIB)" type="time" value={draft.start} onChange={(changeEvent) => set("start", changeEvent.target.value)} error={errors.start} />
        <TextField label="Jam selesai (WIB)" type="time" value={draft.end} onChange={(changeEvent) => set("end", changeEvent.target.value)} error={errors.end} hint="Opsional." />
        <TextField label="Venue" maxLength={120} value={draft.venue} onChange={(changeEvent) => set("venue", changeEvent.target.value)} error={errors.venue} hint="Kosong = TBA." />
        <TextField label="Link Google Maps" type="url" inputMode="url" maxLength={500} placeholder="https://maps.app.goo.gl/..." value={draft.venueMapsUrl} onChange={(changeEvent) => set("venueMapsUrl", changeEvent.target.value)} error={errors.venueMapsUrl} hint="Opsional. Nama venue di halaman peserta jadi tautan ke Maps." />
        <TextField className="settings-span" label="Detail alamat" maxLength={300} placeholder="Jalan, nomor, kelurahan, kota" value={draft.venueAddress} onChange={(changeEvent) => set("venueAddress", changeEvent.target.value)} error={errors.venueAddress} hint="Opsional. Tampil di bawah nama venue." />
        <TextField label="Tanggal technical meeting" type="date" value={draft.meetingDate} onChange={(changeEvent) => set("meetingDate", changeEvent.target.value)} error={errors.meetingDate} hint="Target tiket terkirim H-3 sebelumnya." />
        <TextField label="Jam technical meeting (WIB)" type="time" value={draft.meetingTime} onChange={(changeEvent) => set("meetingTime", changeEvent.target.value)} />
      </div>

      <Switch
        checked={draft.confirmed}
        onChange={(value) => set("confirmed", value)}
        label={draft.confirmed ? "Jadwal sudah final" : "Jadwal sementara (dapat berubah)"}
        description="Selama belum final, halaman depan, tiket dan email menandai tanggal sebagai dapat berubah."
      />
      {errors.confirmed ? <Alert tone="danger">{errors.confirmed}</Alert> : null}
      {formError ? <Alert tone="danger">{formError}</Alert> : null}

      <div className="settings-footer">
        <span className={["settings-dirty", dirty ? "is-dirty" : ""].filter(Boolean).join(" ")} aria-live="polite">
          {dirty ? "Ada perubahan yang belum disimpan" : "Tersimpan"}
        </span>
        <div className="settings-action-buttons">
          <Button variant="outline" disabled={!dirty || saving} onClick={() => { setDraft(toScheduleDraft(event)); setErrors({}); setFormError(null); }}>
            Batalkan
          </Button>
          <Button variant="primary" type="submit" disabled={!dirty} loading={saving} loadingText="Menyimpan…">
            Simpan nama & jadwal
          </Button>
        </div>
      </div>
    </form>
  );
}
