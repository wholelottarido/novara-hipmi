"use client";

import { SCANNER_UNDO_WINDOW_MINUTES, type AdminRole, type CheckInScanView } from "@hipmi/contracts";
import { Camera, CameraOff, CircleCheck, Keyboard, RotateCcw, ScanLine, SwitchCamera, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { TextAreaField, TextField } from "@/components/ui/field";
import { canOfferUndo, confirmCheckIn, scanCode, scanViewOf } from "@/lib/admin-check-in";
import { UndoCheckInForm } from "./undo-check-in-form";

const IDENTITY_SHORTCUTS = ["KTP dicocokkan", "Kartu identitas lain dicocokkan", "Dikenali panitia"];
/** Same code read again within this window is ignored (the camera sees one QR many times per second). */
const REPEAT_MS = 4000;
const SCAN_INTERVAL_MS = 180;

type Facing = "environment" | "user";
type CameraState = { kind: "off" } | { kind: "starting" } | { kind: "on" } | { kind: "error"; message: string };

type Result =
  | { kind: "idle" }
  | { kind: "looking"; code: string }
  | { kind: "scanned"; code: string; view: CheckInScanView }
  | { kind: "done"; view: CheckInScanView }
  | { kind: "undo"; view: CheckInScanView }
  | { kind: "undone"; view: CheckInScanView }
  | { kind: "failed"; code: string; title: string; message: string; view: CheckInScanView | null };

interface HistoryEntry {
  id: number;
  at: Date;
  name: string;
  outcome: "in" | "warn" | "bad";
  label: string;
}

/** Minimal typing for the Barcode Detection API (Chromium/Android); jsQR covers other browsers. */
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue: string }>>;
}
type BarcodeDetectorCtor = new (options: { formats: string[] }) => BarcodeDetectorLike;

const VERDICT_COPY: Record<Exclude<CheckInScanView["verdict"], "READY">, { title: string; message: string; tone: "warn" | "bad" }> = {
  ALREADY_CHECKED_IN: { title: "Sudah check-in", message: "Kehadiran tidak dicatat dua kali.", tone: "warn" },
  NOT_PAID: { title: "Belum lunas", message: "Pembayaran belum terverifikasi. Arahkan ke meja panitia.", tone: "bad" },
  TICKET_REVOKED: { title: "QR tidak berlaku", message: "Tiket ini dibatalkan atau sudah diganti QR baru. Minta peserta membuka tiket terbaru.", tone: "bad" },
  NOT_FOUND: { title: "Kode tidak dikenal", message: "Tidak ada peserta atau tamu dengan kode ini di acara ini.", tone: "bad" }
};

const formatTime = (iso: string | Date) =>
  new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

function vibrate(pattern: number | number[]) {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(pattern);
}

function cameraErrorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Izin kamera ditolak. Izinkan kamera di pengaturan browser, atau ketik kode di bawah.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "Kamera tidak ditemukan di perangkat ini. Ketik kode di bawah.";
  if (name === "NotReadableError") return "Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu lalu coba lagi.";
  return "Kamera tidak dapat dinyalakan. Ketik kode di bawah.";
}

export function ScannerPanel({ csrfToken, role, adminEmail }: { csrfToken: string; role: AdminRole; adminEmail: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const loopRef = useRef<number | null>(null);
  const pausedRef = useRef(false);
  const lastReadRef = useRef<{ code: string; at: number } | null>(null);
  const historyId = useRef(0);
  const liveRef = useRef<HTMLDivElement>(null);
  /** Bumped on every (re)start so a loop from a previous camera stops by itself. */
  const loopGen = useRef(0);
  const [facing, setFacing] = useState<Facing>("environment");
  const [canFlip, setCanFlip] = useState(false);
  const [camera, setCamera] = useState<CameraState>({ kind: "off" });
  const [result, setResult] = useState<Result>({ kind: "idle" });
  const [manual, setManual] = useState("");
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const releaseStream = useCallback(() => {
    loopGen.current += 1;
    if (loopRef.current !== null) window.clearTimeout(loopRef.current);
    loopRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const stopCamera = useCallback(() => {
    releaseStream();
    setCamera((current) => (current.kind === "error" ? current : { kind: "off" }));
  }, [releaseStream]);

  const lookup = useCallback(
    async (code: string) => {
      pausedRef.current = true;
      setResult({ kind: "looking", code });
      const response = await scanCode(code, csrfToken);
      if (response.ok) {
        setResult({ kind: "scanned", code, view: response.data });
        vibrate(response.data.verdict === "READY" ? 60 : [80, 60, 80]);
      } else {
        setResult({ kind: "failed", code, title: "Kode tidak dapat diperiksa", message: response.fieldErrors?.code?.[0] ?? response.message, view: null });
        vibrate([80, 60, 80]);
      }
    },
    [csrfToken]
  );

  // Camera frames → QR text. BarcodeDetector when present (fast, native), jsQR otherwise (loaded on demand).
  const startLoop = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    const Native = (globalThis as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    let detector: BarcodeDetectorLike | null = null;
    if (Native) {
      try {
        detector = new Native({ formats: ["qr_code"] });
      } catch {
        detector = null;
      }
    }
    const jsQR = detector ? null : (await import("jsqr")).default;
    const gen = loopGen.current;

    const tick = async () => {
      if (!streamRef.current || gen !== loopGen.current) return;
      if (!pausedRef.current && video.readyState >= 2 && video.videoWidth > 0) {
        let text: string | null = null;
        try {
          if (detector) {
            text = (await detector.detect(video))[0]?.rawValue ?? null;
          } else if (jsQR) {
            const scale = Math.min(1, 640 / video.videoWidth);
            const width = Math.round(video.videoWidth * scale);
            const height = Math.round(video.videoHeight * scale);
            const canvas = (canvasRef.current ??= document.createElement("canvas"));
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext("2d", { willReadFrequently: true });
            if (context) {
              context.drawImage(video, 0, 0, width, height);
              text = jsQR(context.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: "dontInvert" })?.data ?? null;
            }
          }
        } catch {
          text = null;
        }
        const now = Date.now();
        const last = lastReadRef.current;
        if (text && !(last && last.code === text && now - last.at < REPEAT_MS)) {
          lastReadRef.current = { code: text, at: now };
          void lookup(text);
        }
      }
      if (gen !== loopGen.current) return;
      loopRef.current = window.setTimeout(() => void tick(), SCAN_INTERVAL_MS);
    };
    void tick();
  }, [lookup]);

  const startCamera = useCallback(async (want: Facing) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera({ kind: "error", message: "Browser ini tidak mendukung kamera (atau halaman tidak dibuka lewat HTTPS). Ketik kode di bawah." });
      return;
    }
    releaseStream();
    setCamera({ kind: "starting" });
    try {
      // `exact` really switches lenses on phones; laptops with one webcam reject it, so fall back to `ideal`.
      const stream = await navigator.mediaDevices
        .getUserMedia({ video: { facingMode: { exact: want } }, audio: false })
        .catch(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: want } }, audio: false }));
      streamRef.current = stream;
      setFacing(want);
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }
      setCamera({ kind: "on" });
      void startLoop();
      // Device labels/counts are only reliable after permission was granted.
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      setCanFlip(devices.filter((device) => device.kind === "videoinput").length > 1);
    } catch (error) {
      setCamera({ kind: "error", message: cameraErrorMessage(error) });
    }
  }, [releaseStream, startLoop]);

  // On phones the result sits below the camera: bring it into view as soon as it changes.
  useEffect(() => {
    if (result.kind === "idle") return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    liveRef.current?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [result.kind]);

  // Never leave the camera running: off when leaving the page or hiding the tab.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") stopCamera();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      stopCamera();
    };
  }, [stopCamera]);

  function record(entry: Omit<HistoryEntry, "id" | "at">) {
    historyId.current += 1;
    const item = { ...entry, id: historyId.current, at: new Date() };
    setHistory((current) => [item, ...current].slice(0, 8));
  }

  function next() {
    setResult({ kind: "idle" });
    lastReadRef.current = null;
    pausedRef.current = false;
  }

  async function submitManual(event: FormEvent) {
    event.preventDefault();
    const code = manual.trim();
    if (code.length < 3) {
      setResult({ kind: "failed", code, title: "Kode terlalu pendek", message: "Ketik nomor pendaftaran (REG-XXXXXXXX) atau kode undangan tamu.", view: null });
      return;
    }
    await lookup(code);
  }

  async function confirm(code: string, note: string) {
    const response = await confirmCheckIn(code, note, csrfToken);
    if (response.ok) {
      setResult({ kind: "done", view: response.data });
      setManual("");
      vibrate(120);
      record({ name: response.data.subject?.name ?? code, outcome: "in", label: "Masuk" });
      return null;
    }
    if (response.code === "IDENTITY_NOTE_REQUIRED") return response.fieldErrors?.identityNote?.[0] ?? response.message;
    const view = scanViewOf(response.details);
    const copy = view && view.verdict !== "READY" ? VERDICT_COPY[view.verdict] : null;
    setResult({ kind: "failed", code, title: copy?.title ?? "Check-in gagal", message: response.message, view });
    vibrate([80, 60, 80]);
    record({ name: view?.subject?.name ?? code, outcome: view?.verdict === "ALREADY_CHECKED_IN" ? "warn" : "bad", label: copy?.title ?? "Gagal" });
    return null;
  }

  /** Undo is offered only where the API would allow it: organizers always, a scanner for its own recent check-in. */
  function undoFor(view: CheckInScanView | null): (() => void) | undefined {
    if (!view?.subject || !canOfferUndo(role, adminEmail, view.checkIn, SCANNER_UNDO_WINDOW_MINUTES)) return undefined;
    return () => setResult({ kind: "undo", view });
  }

  function undone(view: CheckInScanView) {
    setResult({ kind: "undone", view });
    vibrate(60);
    record({ name: view.subject?.name ?? "-", outcome: "warn", label: "Check-in dibatalkan" });
  }

  const cameraOn = camera.kind === "on" || camera.kind === "starting";

  return (
    <div className="admin-stack scan-stack">
      <section className="admin-panel scan-panel" aria-labelledby="scan-title">
        <div className="guest-toolbar">
          <h2 id="scan-title" className="payment-mode-title">
            Pindai QR
          </h2>
          {cameraOn ? (
            <div className="scan-tools">
              {canFlip ? (
                <Button
                  variant="outline"
                  size="sm"
                  icon={<SwitchCamera aria-hidden="true" />}
                  disabled={camera.kind === "starting"}
                  onClick={() => void startCamera(facing === "environment" ? "user" : "environment")}
                >
                  {facing === "environment" ? "Kamera depan" : "Kamera belakang"}
                </Button>
              ) : null}
              <Button variant="outline" size="sm" icon={<CameraOff aria-hidden="true" />} onClick={stopCamera}>
                Matikan kamera
              </Button>
            </div>
          ) : null}
        </div>

        <div className={["scan-viewport", cameraOn ? "is-on" : ""].filter(Boolean).join(" ")}>
          <video ref={videoRef} className={["scan-video", facing === "user" ? "is-mirror" : ""].filter(Boolean).join(" ")} playsInline muted aria-label="Tampilan kamera untuk memindai QR" />
          {cameraOn ? <span className="scan-frame" aria-hidden="true" /> : null}
          {!cameraOn ? (
            <div className="scan-placeholder">
              <ScanLine aria-hidden="true" />
              <p>Arahkan kamera ke QR tiket peserta atau QR undangan tamu.</p>
              <Button variant="primary" icon={<Camera aria-hidden="true" />} onClick={() => void startCamera(facing)}>
                Nyalakan kamera
              </Button>
            </div>
          ) : null}
          {camera.kind === "starting" ? <p className="scan-hint" role="status">Menyalakan kamera…</p> : null}
          {camera.kind === "on" && result.kind === "idle" ? <p className="scan-hint">Mencari QR…</p> : null}
        </div>
        {camera.kind === "error" ? (
          <Alert tone="warning" title="Kamera tidak aktif">
            {camera.message}
          </Alert>
        ) : null}

        <form className="scan-manual" onSubmit={(event) => void submitManual(event)} noValidate>
          <TextField
            label="Atau ketik kode"
            hint="Nomor pendaftaran (REG-XXXXXXXX) atau kode undangan tamu. Wajib cek identitas."
            value={manual}
            onChange={(event) => setManual(event.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={200}
          />
          <Button type="submit" variant="primary" icon={<Keyboard aria-hidden="true" />} loading={result.kind === "looking"} loadingText="Memeriksa…">
            Periksa
          </Button>
        </form>
      </section>

      <div ref={liveRef} aria-live="polite" className="scan-live">
        {result.kind === "looking" ? (
          <div className="scan-result is-looking" role="status">
            <p className="scan-verdict">Memeriksa kode…</p>
          </div>
        ) : null}
        {result.kind === "scanned" && result.view.verdict === "READY" ? (
          <ReadyCard key={result.code} code={result.code} view={result.view} onConfirm={confirm} onCancel={next} />
        ) : null}
        {result.kind === "scanned" && result.view.verdict !== "READY" ? (
          <VerdictCard
            view={result.view}
            title={VERDICT_COPY[result.view.verdict].title}
            message={VERDICT_COPY[result.view.verdict].message}
            tone={VERDICT_COPY[result.view.verdict].tone}
            onNext={next}
            onUndo={result.view.verdict === "ALREADY_CHECKED_IN" ? undoFor(result.view) : undefined}
          />
        ) : null}
        {result.kind === "failed" ? (
          <VerdictCard
            view={result.view}
            title={result.title}
            message={result.message}
            tone={result.view?.verdict === "ALREADY_CHECKED_IN" ? "warn" : "bad"}
            onNext={next}
            onUndo={result.view?.verdict === "ALREADY_CHECKED_IN" ? undoFor(result.view) : undefined}
          />
        ) : null}
        {result.kind === "done" ? <DoneCard view={result.view} onNext={next} onUndo={undoFor(result.view)} /> : null}
        {result.kind === "undo" && result.view.subject ? (
          <div className="scan-result is-warn">
            <p className="scan-verdict">
              Batalkan <span className="scan-nowrap">check-in</span>
            </p>
            <Subject view={result.view} />
            <UndoCheckInForm
              code={result.view.subject.ref}
              csrfToken={csrfToken}
              summary={result.view.checkIn ? `Tercatat ${formatTime(result.view.checkIn.at)} WIB oleh ${result.view.checkIn.by}.` : null}
              onBack={next}
              onDone={undone}
            />
          </div>
        ) : null}
        {result.kind === "undone" ? <UndoneCard view={result.view} onNext={next} /> : null}
      </div>

      {history.length > 0 ? (
        <section className="admin-panel scan-history" aria-labelledby="scan-history-title">
          <h2 id="scan-history-title" className="payment-mode-title">
            Riwayat perangkat ini
          </h2>
          <ul>
            {history.map((entry) => (
              <li key={entry.id} className={`is-${entry.outcome}`}>
                <span className="scan-history-time">{formatTime(entry.at)}</span>
                <span className="scan-history-name">{entry.name}</span>
                <span className="scan-history-label">{entry.label}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Subject({ view }: { view: CheckInScanView }) {
  const subject = view.subject;
  if (!subject) return null;
  return (
    <div className="scan-subject">
      <p className="scan-kind">
        {subject.kind === "guest" ? "Tamu undangan" : subject.category?.title ?? "Peserta"}
        <span className="guest-ref">{subject.ref}</span>
      </p>
      <p className="scan-name">{subject.name}</p>
      {subject.kind === "participant" && subject.contactName && subject.contactName !== subject.name ? <p className="scan-detail">Perwakilan: {subject.contactName}</p> : null}
      {subject.members.length > 0 ? <p className="scan-detail">Pemain: {subject.members.join(" · ")}</p> : null}
      {subject.delegation ? <p className="scan-detail">{subject.delegation}</p> : null}
    </div>
  );
}

function ReadyCard({
  code,
  view,
  onConfirm,
  onCancel
}: {
  code: string;
  view: CheckInScanView;
  onConfirm: (code: string, note: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const isTeam = view.subject?.category?.type === "TOURNAMENT";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (view.requiresIdentityNote && note.trim().length < 3) {
      setError("Tulis cara identitas diverifikasi (mis. KTP dicocokkan).");
      return;
    }
    setSaving(true);
    const problem = await onConfirm(code, note.trim());
    setSaving(false);
    if (problem) setError(problem);
  }

  return (
    <form className="scan-result is-ready" onSubmit={(event) => void submit(event)} noValidate>
      <p className="scan-verdict">Siap check-in</p>
      <Subject view={view} />
      {isTeam ? <p className="scan-note">Satu QR untuk satu tim. Pastikan anggota yang datang sesuai daftar.</p> : null}
      {view.requiresIdentityNote ? (
        <>
          <TextAreaField
            label={view.subject?.kind === "guest" ? "Cara verifikasi identitas tamu" : "Cara verifikasi identitas (kode diketik manual)"}
            required
            rows={2}
            maxLength={300}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              setError(undefined);
            }}
            error={error}
          />
          <div className="guest-shortcuts" aria-label="Isi cepat">
            {IDENTITY_SHORTCUTS.map((shortcut) => (
              <button
                key={shortcut}
                type="button"
                className={["guest-chip", note === shortcut ? "is-active" : ""].filter(Boolean).join(" ")}
                onClick={() => {
                  setNote(shortcut);
                  setError(undefined);
                }}
              >
                {shortcut}
              </button>
            ))}
          </div>
        </>
      ) : error ? (
        <Alert tone="danger">{error}</Alert>
      ) : null}
      <div className="scan-actions">
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
          Batal
        </Button>
        <Button type="submit" variant="accent" icon={<CircleCheck aria-hidden="true" />} loading={saving} loadingText="Mencatat…">
          Catat check-in
        </Button>
      </div>
    </form>
  );
}

function VerdictCard({
  view,
  title,
  message,
  tone,
  onNext,
  onUndo
}: {
  view: CheckInScanView | null;
  title: string;
  message: string;
  tone: "warn" | "bad";
  onNext: () => void;
  onUndo?: (() => void) | undefined;
}) {
  return (
    <div className={`scan-result is-${tone}`} role={tone === "bad" ? "alert" : "status"}>
      <p className="scan-verdict">{title}</p>
      <p className="scan-message">{message}</p>
      {view?.checkIn ? (
        <p className="scan-detail">
          Tercatat {formatTime(view.checkIn.at)} WIB oleh {view.checkIn.by}
          {view.checkIn.identityNote ? ` · ${view.checkIn.identityNote}` : ""}
        </p>
      ) : null}
      {view ? <Subject view={view} /> : null}
      <div className="scan-actions">
        {onUndo ? (
          <Button variant="outline" icon={<Undo2 aria-hidden="true" />} onClick={onUndo}>
            Batalkan check-in
          </Button>
        ) : null}
        <Button variant="primary" icon={<RotateCcw aria-hidden="true" />} onClick={onNext}>
          Scan berikutnya
        </Button>
      </div>
    </div>
  );
}

function DoneCard({ view, onNext, onUndo }: { view: CheckInScanView; onNext: () => void; onUndo?: (() => void) | undefined }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div className="scan-result is-done" role="status">
      <p className="scan-verdict">Masuk.</p>
      <Subject view={view} />
      {view.checkIn ? <p className="scan-detail">Check-in {formatTime(view.checkIn.at)} WIB</p> : null}
      <div className="scan-actions">
        {onUndo ? (
          <Button variant="outline" icon={<Undo2 aria-hidden="true" />} onClick={onUndo}>
            Batalkan check-in
          </Button>
        ) : null}
        <Button ref={ref} variant="primary" icon={<ScanLine aria-hidden="true" />} onClick={onNext}>
          Scan berikutnya
        </Button>
      </div>
    </div>
  );
}

function UndoneCard({ view, onNext }: { view: CheckInScanView; onNext: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div className="scan-result is-warn" role="status">
      <p className="scan-verdict">
        <span className="scan-nowrap">Check-in</span> dibatalkan.
      </p>
      <p className="scan-message">Kehadiran sudah dihapus. Bila orangnya memang berhak masuk, scan ulang QR-nya.</p>
      <Subject view={view} />
      <div className="scan-actions">
        <Button ref={ref} variant="primary" icon={<ScanLine aria-hidden="true" />} onClick={onNext}>
          Scan berikutnya
        </Button>
      </div>
    </div>
  );
}
