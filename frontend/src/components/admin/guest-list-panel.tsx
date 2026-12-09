"use client";

import { SCANNER_UNDO_WINDOW_MINUTES, type AdminRole, type GuestListView, type GuestView } from "@hipmi/contracts";
import { CircleCheck, Mail, Search, Trash2, Undo2, UserPlus, Users } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert, Skeleton, StatusPill } from "@/components/ui/feedback";
import { TextAreaField, TextField } from "@/components/ui/field";
import { canOfferUndo } from "@/lib/admin-check-in";
import { checkInGuest, createGuest, deleteGuest, fetchGuests, resendInvitation, type GuestStatusFilter } from "@/lib/admin-guests";
import { UndoCheckInForm } from "./undo-check-in-form";

const PAGE_SIZE = 50;
const FILTERS: Array<{ value: GuestStatusFilter; label: string }> = [
  { value: "all", label: "Semua" },
  { value: "pending", label: "Belum hadir" },
  { value: "checked-in", label: "Sudah hadir" }
];
const IDENTITY_SHORTCUTS = ["KTP dicocokkan", "Kartu identitas lain dicocokkan", "Undangan fisik dicocokkan"];

type ListState =
  | { kind: "loading" }
  | { kind: "ready"; view: GuestListView; loadingMore: boolean; refreshing: boolean }
  | { kind: "error"; status: number; message: string };

type Notice = { tone: "success" | "warning" | "danger"; title: string; message?: string } | null;

const formatTime = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

export function GuestListPanel({ csrfToken, canManage, role, adminEmail }: { csrfToken: string; canManage: boolean; role: AdminRole; adminEmail: string }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<GuestStatusFilter>("all");
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState<ListState>({ kind: "loading" });
  const [notice, setNotice] = useState<Notice>(null);
  const [checkInTarget, setCheckInTarget] = useState<GuestView | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<GuestView | null>(null);
  const [undoTarget, setUndoTarget] = useState<GuestView | null>(null);
  const [inviteTarget, setInviteTarget] = useState<GuestView | null>(null);
  const [justCheckedIn, setJustCheckedIn] = useState<string | null>(null);
  const firstLoad = useRef(true);

  // Debounced search: typing waits 300 ms; filter changes and reloads apply immediately.
  useEffect(() => {
    const controller = new AbortController();
    const delay = firstLoad.current ? 0 : 300;
    firstLoad.current = false;
    const timer = window.setTimeout(() => {
      // Keep the current rows visible but marked stale while the new result loads.
      setState((current) => (current.kind === "ready" ? { ...current, refreshing: true } : current));
      void fetchGuests({ q: query, status, limit: PAGE_SIZE }, controller.signal).then((result) => {
        if (controller.signal.aborted) return;
        setState(result.ok ? { kind: "ready", view: result.data, loadingMore: false, refreshing: false } : { kind: "error", status: result.status, message: result.message });
      });
    }, delay);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, status, reloadKey]);

  const reload = () => setReloadKey((value) => value + 1);

  async function loadMore() {
    if (state.kind !== "ready") return;
    const current = state.view;
    setState({ kind: "ready", view: current, loadingMore: true, refreshing: false });
    const result = await fetchGuests({ q: query, status, offset: current.items.length, limit: PAGE_SIZE });
    if (result.ok) {
      setState({ kind: "ready", view: { ...result.data, items: [...current.items, ...result.data.items] }, loadingMore: false, refreshing: false });
    } else {
      setState({ kind: "ready", view: current, loadingMore: false, refreshing: false });
      setNotice({ tone: "danger", title: "Gagal memuat tamu berikutnya", message: result.message });
    }
  }

  function onCheckedIn(guest: GuestView) {
    setCheckInTarget(null);
    // Apply the server's answer immediately (door speed); the background reload then reconciles filters/totals.
    setState((current) => {
      if (current.kind !== "ready") return current;
      const wasPending = current.view.items.some((item) => item.id === guest.id && !item.checkIn);
      return {
        ...current,
        view: {
          ...current.view,
          items: current.view.items.map((item) => (item.id === guest.id ? guest : item)),
          totals: { ...current.view.totals, checkedIn: current.view.totals.checkedIn + (wasPending ? 1 : 0) }
        }
      };
    });
    setJustCheckedIn(guest.id);
    setNotice({ tone: "success", title: `${guest.name} sudah check-in`, message: guest.checkIn ? `Tercatat ${formatTime(guest.checkIn.at)} WIB.` : undefined });
    reload();
  }

  function onAlreadyCheckedIn(name: string) {
    setCheckInTarget(null);
    setNotice({ tone: "warning", title: `${name} sudah check-in sebelumnya`, message: "Kehadiran tidak dicatat dua kali. Lihat waktu dan petugasnya di daftar." });
    reload();
  }

  const totals = state.kind === "ready" ? state.view.totals : null;

  return (
    <div className="admin-stack guest-stack">
      <dl className="guest-stats" aria-label="Ringkasan guest list">
        <div>
          <dt>Total tamu</dt>
          <dd>{totals ? totals.all : "–"}</dd>
        </div>
        <div className="is-accent">
          <dt>Sudah hadir</dt>
          <dd>{totals ? totals.checkedIn : "–"}</dd>
        </div>
        <div>
          <dt>Belum hadir</dt>
          <dd>{totals ? totals.all - totals.checkedIn : "–"}</dd>
        </div>
      </dl>

      {notice ? (
        <Alert tone={notice.tone} title={notice.title}>
          {notice.message}
        </Alert>
      ) : null}

      <section className="admin-panel guest-panel" aria-labelledby="guest-list-title">
        <div className="guest-toolbar">
          <h2 id="guest-list-title" className="payment-mode-title">Tamu undangan</h2>
          {canManage ? (
            <Button variant="primary" size="sm" icon={<UserPlus aria-hidden="true" />} onClick={() => setAddOpen(true)}>
              Tambah tamu
            </Button>
          ) : null}
        </div>

        <div className="guest-filters">
          <TextField
            label="Cari tamu"
            type="search"
            placeholder="Nama, kode undangan, atau delegasi"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            trailing={<Search className="guest-search-icon" aria-hidden="true" />}
            autoComplete="off"
          />
          <div className="guest-segments" role="radiogroup" aria-label="Filter kehadiran">
            {FILTERS.map((filter) => (
              <label key={filter.value} className="guest-segment">
                <input type="radio" name="guest-status" value={filter.value} checked={status === filter.value} onChange={() => setStatus(filter.value)} />
                <span>{filter.label}</span>
              </label>
            ))}
          </div>
        </div>

        {state.kind === "loading" ? (
          <div className="guest-list" role="status">
            <span className="sr-only">Memuat guest list…</span>
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} width="100%" height="4.5rem" />
            ))}
          </div>
        ) : null}

        {state.kind === "error" ? (
          <>
            <Alert tone="danger" title={state.status === 404 ? "Guest list belum tersedia" : "Guest list tidak dapat dimuat"}>
              {state.message}
            </Alert>
            {state.status !== 404 && state.status !== 403 ? (
              <Button variant="primary" onClick={reload}>
                Coba lagi
              </Button>
            ) : null}
          </>
        ) : null}

        {state.kind === "ready" && state.view.items.length === 0 ? (
          <div className="guest-empty">
            <Users aria-hidden="true" />
            {state.view.totals.all === 0 ? (
              <>
                <p className="guest-empty-title">Belum ada tamu undangan.</p>
                <p>{canManage ? "Tambahkan tamu agar panitia bisa mencatat kehadiran di pintu masuk." : "Minta admin menambahkan tamu undangan."}</p>
              </>
            ) : status === "pending" && !query.trim() ? (
              <>
                <p className="guest-empty-title">Semua tamu sudah hadir.</p>
                <p>{state.view.totals.checkedIn} dari {state.view.totals.all} tamu undangan tercatat check-in.</p>
              </>
            ) : status === "checked-in" && !query.trim() ? (
              <>
                <p className="guest-empty-title">Belum ada tamu yang check-in.</p>
                <p>Kehadiran muncul di sini setelah panitia mencatat check-in.</p>
              </>
            ) : (
              <>
                <p className="guest-empty-title">Tidak ada tamu yang cocok.</p>
                <p>Coba kata kunci lain atau ubah filter kehadiran.</p>
              </>
            )}
          </div>
        ) : null}

        {state.kind === "ready" && state.view.items.length > 0 ? (
          <>
            <p className="guest-count" aria-live="polite">
              {state.refreshing ? "Memperbarui…" : `Menampilkan ${state.view.items.length} dari ${state.view.matched} tamu`}
            </p>
            <ul className={["guest-list", state.refreshing ? "is-refreshing" : ""].filter(Boolean).join(" ")} aria-busy={state.refreshing || undefined}>
              {state.view.items.map((guest) => (
                <li key={guest.id} className={["guest-row", guest.checkIn ? "is-in" : "", justCheckedIn === guest.id ? "is-new" : ""].filter(Boolean).join(" ")}>
                  <div className="guest-info">
                    <p className="guest-name">{guest.name}</p>
                    <p className="guest-meta">
                      <span className="guest-ref">{guest.invitationRef}</span>
                      {guest.delegationInfo ? <span>{guest.delegationInfo}</span> : null}
                    </p>
                    {guest.notes ? <p className="guest-notes">{guest.notes}</p> : null}
                    {guest.email ? (
                      <p className="guest-invite">
                        <Mail aria-hidden="true" />
                        <span className="guest-email">{guest.email}</span>
                        <InviteStatus invite={guest.invite} />
                      </p>
                    ) : null}
                  </div>
                  <div className="guest-action">
                    {guest.checkIn ? (
                      <div className="guest-buttons guest-buttons-in">
                        <div className="guest-in">
                          <StatusPill tone="success">Hadir {formatTime(guest.checkIn.at)}</StatusPill>
                          <span>
                            {guest.checkIn.identityNote} · {guest.checkIn.by}
                          </span>
                        </div>
                        {canOfferUndo(role, adminEmail, guest.checkIn, SCANNER_UNDO_WINDOW_MINUTES) ? (
                          <button type="button" className="guest-delete" aria-label={`Batalkan check-in ${guest.name}`} title="Batalkan check-in" onClick={() => setUndoTarget(guest)}>
                            <Undo2 aria-hidden="true" />
                          </button>
                        ) : null}
                        {canManage ? (
                          <button type="button" className="guest-delete" aria-label={`Hapus ${guest.name}`} title="Hapus tamu" onClick={() => setDeleteTarget(guest)}>
                            <Trash2 aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <div className="guest-buttons">
                        {canManage ? (
                          <button type="button" className="guest-delete" aria-label={`Hapus ${guest.name}`} title="Hapus tamu" onClick={() => setDeleteTarget(guest)}>
                            <Trash2 aria-hidden="true" />
                          </button>
                        ) : null}
                        {canManage ? (
                          <button
                            type="button"
                            className="guest-delete guest-mail"
                            aria-label={`${guest.email ? "Kirim ulang" : "Kirim"} undangan ke ${guest.name}`}
                            title={guest.email ? "Kirim ulang undangan QR" : "Kirim undangan QR"}
                            onClick={() => setInviteTarget(guest)}
                          >
                            <Mail aria-hidden="true" />
                          </button>
                        ) : null}
                        <Button variant="accent" size="sm" icon={<CircleCheck aria-hidden="true" />} onClick={() => setCheckInTarget(guest)}>
                          Check-in
                        </Button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {state.view.items.length < state.view.matched ? (
              <Button variant="outline" className="guest-more" loading={state.loadingMore} loadingText="Memuat…" onClick={() => void loadMore()}>
                Muat lebih banyak
              </Button>
            ) : null}
          </>
        ) : null}
      </section>

      <CheckInDialog
        guest={checkInTarget}
        csrfToken={csrfToken}
        onClose={() => setCheckInTarget(null)}
        onDone={onCheckedIn}
        onAlready={onAlreadyCheckedIn}
      />
      {canManage ? (
        <InviteDialog
          guest={inviteTarget}
          csrfToken={csrfToken}
          onClose={() => setInviteTarget(null)}
          onDone={(guest, queued) => {
            setInviteTarget(null);
            setState((current) =>
              current.kind === "ready" ? { ...current, view: { ...current.view, items: current.view.items.map((item) => (item.id === guest.id ? guest : item)) } } : current
            );
            setNotice(
              queued
                ? { tone: "success", title: `Undangan untuk ${guest.name} dijadwalkan`, message: `Email berisi QR undangan dikirim ke ${guest.email ?? "-"} dalam beberapa detik.` }
                : { tone: "warning", title: "Undangan masih dalam antrean", message: "Email sebelumnya belum terkirim; tidak dibuat duplikat." }
            );
          }}
        />
      ) : null}
      <Dialog open={undoTarget !== null} onClose={() => setUndoTarget(null)} title="Batalkan check-in tamu">
        {undoTarget?.checkIn ? (
          <UndoCheckInForm
            key={undoTarget.id}
            code={undoTarget.invitationRef}
            csrfToken={csrfToken}
            summary={`${undoTarget.name} (${undoTarget.invitationRef}) · check-in ${formatTime(undoTarget.checkIn.at)} WIB oleh ${undoTarget.checkIn.by}.`}
            onBack={() => setUndoTarget(null)}
            onDone={() => {
              const guest = undoTarget;
              setUndoTarget(null);
              setState((current) =>
                current.kind === "ready"
                  ? {
                      ...current,
                      view: {
                        ...current.view,
                        items: current.view.items.map((item) => (item.id === guest.id ? { ...item, checkIn: null } : item)),
                        totals: { ...current.view.totals, checkedIn: Math.max(0, current.view.totals.checkedIn - 1) }
                      }
                    }
                  : current
              );
              setNotice({ tone: "success", title: `Check-in ${guest.name} dibatalkan`, message: "Tamu bisa di-check-in ulang setelah identitasnya diverifikasi." });
              reload();
            }}
          />
        ) : null}
      </Dialog>
      {canManage ? (
        <DeleteGuestDialog
          guest={deleteTarget}
          csrfToken={csrfToken}
          onClose={() => setDeleteTarget(null)}
          onDeleted={(guest) => {
            setDeleteTarget(null);
            setState((current) =>
              current.kind === "ready"
                ? {
                    ...current,
                    view: {
                      ...current.view,
                      items: current.view.items.filter((item) => item.id !== guest.id),
                      matched: Math.max(0, current.view.matched - 1),
                      totals: {
                        all: Math.max(0, current.view.totals.all - 1),
                        checkedIn: Math.max(0, current.view.totals.checkedIn - (guest.checkIn ? 1 : 0))
                      }
                    }
                  }
                : current
            );
            setNotice({ tone: "success", title: `${guest.name} dihapus dari guest list`, message: `Kode undangan ${guest.invitationRef} kini bisa dipakai lagi.` });
            reload();
          }}
          onBlocked={(message) => {
            setDeleteTarget(null);
            setNotice({ tone: "warning", title: "Tamu tidak dihapus", message });
            reload();
          }}
        />
      ) : null}
      {canManage ? (
        <AddGuestDialog
          open={addOpen}
          csrfToken={csrfToken}
          onClose={() => setAddOpen(false)}
          onCreated={(guest) => {
            setAddOpen(false);
            setNotice({ tone: "success", title: `${guest.name} ditambahkan`, message: `Kode undangan ${guest.invitationRef}.` });
            reload();
          }}
        />
      ) : null}
    </div>
  );
}

function CheckInDialog({
  guest,
  csrfToken,
  onClose,
  onDone,
  onAlready
}: {
  guest: GuestView | null;
  csrfToken: string;
  onClose: () => void;
  onDone: (guest: GuestView) => void;
  onAlready: (name: string) => void;
}) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [lastGuestId, setLastGuestId] = useState<string | null>(null);

  // Reset the form whenever a different guest opens the dialog (state derived from props, no effect).
  if (guest && guest.id !== lastGuestId) {
    setLastGuestId(guest.id);
    setNote("");
    setError(undefined);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!guest) return;
    if (note.trim().length < 3) {
      setError("Tulis cara identitas diverifikasi (mis. KTP dicocokkan).");
      return;
    }
    setSaving(true);
    const result = await checkInGuest(guest.id, { identityNote: note.trim() }, csrfToken);
    setSaving(false);
    if (result.ok) onDone(result.data);
    else if (result.code === "ALREADY_CHECKED_IN") onAlready(guest.name);
    else setError(result.fieldErrors?.identityNote?.[0] ?? result.message);
  }

  return (
    <Dialog
      open={guest !== null}
      onClose={() => {
        if (!saving) onClose();
      }}
      title="Check-in tamu"
      description="Cocokkan identitas dengan kartu identitas atau undangan sebelum mencatat kehadiran. Tanpa undangan bukan berarti tamu."
    >
      {guest ? (
        <form className="dialog-form" onSubmit={(event) => void submit(event)} noValidate>
          <div className="guest-dialog-card">
            <p className="guest-name">{guest.name}</p>
            <p className="guest-meta">
              <span className="guest-ref">{guest.invitationRef}</span>
              {guest.delegationInfo ? <span>{guest.delegationInfo}</span> : null}
            </p>
          </div>
          <TextAreaField
            label="Cara verifikasi identitas"
            required
            maxLength={300}
            rows={2}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              if (error) setError(undefined);
            }}
            error={error}
          />
          <div className="guest-shortcuts" aria-label="Isi cepat">
            {IDENTITY_SHORTCUTS.map((shortcut) => (
              <button
                key={shortcut}
                type="button"
                className={["guest-chip", note === shortcut ? "is-active" : ""].filter(Boolean).join(" ")}
                aria-pressed={note === shortcut}
                onClick={() => {
                  setNote(shortcut);
                  setError(undefined);
                }}
              >
                {shortcut}
              </button>
            ))}
          </div>
          <div className="dialog-footer">
            <Button variant="outline" onClick={onClose} disabled={saving}>
              Batal
            </Button>
            <Button variant="primary" type="submit" loading={saving} loadingText="Mencatat…">
              Konfirmasi hadir
            </Button>
          </div>
        </form>
      ) : null}
    </Dialog>
  );
}

type AddErrors = Partial<Record<"name" | "invitationRef" | "delegationInfo" | "notes" | "email" | "form", string>>;

function AddGuestDialog({
  open,
  csrfToken,
  onClose,
  onCreated
}: {
  open: boolean;
  csrfToken: string;
  onClose: () => void;
  onCreated: (guest: GuestView) => void;
}) {
  const empty = { name: "", invitationRef: "", delegationInfo: "", notes: "", email: "" };
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<AddErrors>({});
  const [saving, setSaving] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setForm(empty);
      setErrors({});
    }
  }

  const update = (field: keyof typeof empty) => (value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined, form: undefined }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (form.name.trim().length < 2) {
      setErrors({ name: "Nama tamu minimal 2 karakter." });
      return;
    }
    setSaving(true);
    const result = await createGuest(
      {
        name: form.name,
        ...(form.invitationRef.trim() ? { invitationRef: form.invitationRef } : {}),
        ...(form.delegationInfo.trim() ? { delegationInfo: form.delegationInfo } : {}),
        ...(form.notes.trim() ? { notes: form.notes } : {}),
        ...(form.email.trim() ? { email: form.email } : {})
      },
      csrfToken
    );
    setSaving(false);
    if (result.ok) {
      onCreated(result.data);
      return;
    }
    const fields = result.fieldErrors ?? {};
    setErrors({
      name: fields.name?.[0],
      invitationRef: fields.invitationRef?.[0],
      delegationInfo: fields.delegationInfo?.[0],
      notes: fields.notes?.[0],
      email: fields.email?.[0],
      form: Object.keys(fields).length === 0 ? result.message : undefined
    });
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      title="Tambah tamu undangan"
      description="Hanya tamu yang benar-benar diundang panitia. Data ini dipakai untuk verifikasi di pintu masuk."
    >
      <form className="dialog-form" onSubmit={(event) => void submit(event)} noValidate>
        <TextField label="Nama tamu" required maxLength={120} value={form.name} onChange={(event) => update("name")(event.target.value)} error={errors.name} autoComplete="off" />
        <TextField
          label="Kode undangan"
          maxLength={32}
          value={form.invitationRef}
          onChange={(event) => update("invitationRef")(event.target.value.toUpperCase())}
          hint="Opsional. Kosongkan agar dibuat otomatis (mis. TAMU-7KQ2MX)."
          error={errors.invitationRef}
          autoComplete="off"
        />
        <TextField
          label="Delegasi / instansi"
          maxLength={160}
          value={form.delegationInfo}
          onChange={(event) => update("delegationInfo")(event.target.value)}
          error={errors.delegationInfo}
          autoComplete="off"
        />
        <TextField
          label="Email tamu"
          type="email"
          maxLength={254}
          value={form.email}
          onChange={(event) => update("email")(event.target.value)}
          hint="Opsional. Bila diisi, undangan berisi QR langsung dikirim ke email ini."
          error={errors.email}
          autoComplete="off"
        />
        <TextAreaField label="Catatan" maxLength={300} rows={2} value={form.notes} onChange={(event) => update("notes")(event.target.value)} error={errors.notes} />
        {errors.form ? <Alert tone="danger">{errors.form}</Alert> : null}
        <div className="dialog-footer">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button variant="primary" type="submit" loading={saving} loadingText="Menyimpan…">
            Simpan tamu
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function DeleteGuestDialog({
  guest,
  csrfToken,
  onClose,
  onDeleted,
  onBlocked
}: {
  guest: GuestView | null;
  csrfToken: string;
  onClose: () => void;
  onDeleted: (guest: GuestView) => void;
  onBlocked: (message: string) => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);
  if (guest && guest.id !== lastId) {
    setLastId(guest.id);
    setError(null);
  }

  async function confirm() {
    if (!guest) return;
    setDeleting(true);
    const result = await deleteGuest(guest.id, csrfToken);
    setDeleting(false);
    if (result.ok || result.status === 404) onDeleted(guest);
    else if (result.code === "GUEST_HAS_RECORDS") onBlocked(result.message);
    else setError(result.message);
  }

  return (
    <Dialog
      open={guest !== null}
      onClose={() => {
        if (!deleting) onClose();
      }}
      title="Hapus tamu ini?"
      description="Tamu akan hilang dari guest list. Tindakan ini tidak bisa dibatalkan."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={deleting}>
            Batal
          </Button>
          <Button variant="danger" loading={deleting} loadingText="Menghapus…" onClick={() => void confirm()}>
            Hapus tamu
          </Button>
        </>
      }
    >
      {guest ? (
        <div className="guest-dialog-card">
          <p className="guest-name">{guest.name}</p>
          <p className="guest-meta">
            <span className="guest-ref">{guest.invitationRef}</span>
            {guest.delegationInfo ? <span>{guest.delegationInfo}</span> : null}
          </p>
        </div>
      ) : null}
      {guest?.checkIn ? (
        <Alert tone="warning" title="Tamu ini sudah check-in">
          Catatan kehadiran ({formatTime(guest.checkIn.at)} WIB, oleh {guest.checkIn.by}) ikut terhapus dari daftar dan hitungan &ldquo;Sudah hadir&rdquo;.
          Jejaknya tetap tersimpan di audit log.
        </Alert>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Dialog>
  );
}

const INVITE_LABEL: Record<NonNullable<GuestView["invite"]>["status"], { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  SENT: { label: "Undangan terkirim", tone: "success" },
  QUEUED: { label: "Undangan dijadwalkan", tone: "neutral" },
  PROCESSING: { label: "Mengirim…", tone: "neutral" },
  FAILED: { label: "Undangan gagal", tone: "danger" },
  CANCELLED: { label: "Undangan dibatalkan", tone: "warning" }
};

function InviteStatus({ invite }: { invite: GuestView["invite"] }) {
  if (!invite) return <span className="guest-invite-status">Belum dikirim</span>;
  if (invite.previewOnly) {
    return (
      <span className="guest-invite-status is-warning" title="Development: alamat ini di luar EMAIL_DEV_ALLOWLIST, jadi hanya dibuat pratinjau lokal.">
        Pratinjau saja (tidak terkirim)
      </span>
    );
  }
  const meta = INVITE_LABEL[invite.status];
  return (
    <span className={`guest-invite-status is-${meta.tone}`} title={invite.lastError ?? undefined}>
      {meta.label}
      {invite.status === "SENT" ? ` · ${formatTime(invite.at)}` : ""}
    </span>
  );
}

function InviteDialog({
  guest,
  csrfToken,
  onClose,
  onDone
}: {
  guest: GuestView | null;
  csrfToken: string;
  onClose: () => void;
  onDone: (guest: GuestView, queued: boolean) => void;
}) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  if (guest && guest.id !== lastId) {
    setLastId(guest.id);
    setEmail(guest.email ?? "");
    setError(undefined);
  }
  const changed = guest !== null && email.trim().toLowerCase() !== (guest.email ?? "");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!guest) return;
    if (!email.trim()) {
      setError("Isi email tamu.");
      return;
    }
    setBusy(true);
    const result = await resendInvitation(guest.id, changed ? email.trim() : "", csrfToken);
    setBusy(false);
    if (result.ok) onDone(result.data.guest, result.data.queued);
    else setError(result.fieldErrors?.email?.[0] ?? result.message);
  }

  return (
    <Dialog
      open={guest !== null}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={guest?.email ? "Kirim ulang undangan" : "Kirim undangan QR"}
      description="Email berisi QR undangan dan kode undangan. Di pintu masuk panitia tetap mencocokkan identitas tamu."
    >
      {guest ? (
        <form className="dialog-form" onSubmit={(event) => void submit(event)} noValidate>
          <div className="guest-dialog-card">
            <p className="guest-name">{guest.name}</p>
            <p className="guest-meta">
              <span className="guest-ref">{guest.invitationRef}</span>
              {guest.delegationInfo ? <span>{guest.delegationInfo}</span> : null}
            </p>
          </div>
          <TextField
            label="Email tamu"
            type="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setError(undefined);
            }}
            error={error}
            autoComplete="off"
          />
          {changed && guest.email ? (
            <Alert tone="warning">Email diganti: tamu mendapat QR baru, dan QR yang terkirim ke {guest.email} tidak berlaku lagi.</Alert>
          ) : null}
          <div className="dialog-footer">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Batal
            </Button>
            <Button variant="primary" type="submit" loading={busy} loadingText="Menjadwalkan…" icon={<Mail aria-hidden="true" />}>
              {guest.email && !changed ? "Kirim ulang" : "Kirim undangan"}
            </Button>
          </div>
        </form>
      ) : null}
    </Dialog>
  );
}
