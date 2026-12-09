"use client";

import { formatWhatsapp, type AdminReportView, type ParticipantStage, type ReportCsvKind, type ReportParticipantRow } from "@hipmi/contracts";
import { Download, Printer, RefreshCw } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Skeleton } from "@/components/ui/feedback";
import { TextAreaField } from "@/components/ui/field";
import { EVENT_NAME } from "@/lib/brand";
import { fetchReport, reportCsvUrl } from "@/lib/admin-reports";
import { formatEventDay, formatEventHours, formatMeeting } from "@/lib/event-schedule";
import { formatRupiah } from "@/lib/format";

type Tab = "minutes" | "finance" | "attendance" | "benefits";

const TABS: Array<{ key: Tab; label: string; csv: Array<{ kind: ReportCsvKind; label: string }> }> = [
  { key: "minutes", label: "Berita acara", csv: [] },
  { key: "finance", label: "Laporan keuangan", csv: [{ kind: "finance", label: "Unduh CSV keuangan" }] },
  { key: "attendance", label: "Daftar hadir & rekap peserta", csv: [{ kind: "participants", label: "Unduh CSV peserta" }] },
  {
    key: "benefits",
    label: "Rekap benefit & tamu",
    csv: [
      { kind: "benefits", label: "Unduh CSV benefit" },
      { kind: "guests", label: "Unduh CSV tamu" }
    ]
  }
];

const STAGE: Record<ParticipantStage, string> = {
  AWAITING_PAYMENT: "Menunggu pembayaran",
  AWAITING_REVIEW: "Menunggu verifikasi",
  CONFIRMED: "Lunas",
  CHECKED_IN: "Hadir",
  EXPIRED: "Kedaluwarsa",
  CANCELLED: "Dibatalkan"
};
const DELEGATION = { HIPMI_PT: "HIPMI PT UNJ", EXTERNAL: "Eksternal" } as const;

const stamp = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }) : "–";

type State = { kind: "loading" } | { kind: "ready"; view: AdminReportView } | { kind: "error"; message: string };

export function ReportsPanel() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [reload, setReload] = useState(0);
  const [tab, setTab] = useState<Tab>("minutes");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void fetchReport(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setState(result.ok ? { kind: "ready", view: result.data } : { kind: "error", message: result.message });
    });
    return () => controller.abort();
  }, [reload]);

  // Print only the open report (the admin shell is hidden by the print stylesheet).
  useEffect(() => {
    document.body.dataset.print = "report";
    return () => {
      delete document.body.dataset.print;
    };
  }, []);

  const current = TABS.find((item) => item.key === tab) ?? TABS[0];
  const view = state.kind === "ready" ? state.view : null;

  return (
    <div className="admin-stack report-stack">
      <div className="report-toolbar">
        <div className="report-tabs" role="tablist" aria-label="Jenis laporan">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              id={`report-tab-${item.key}`}
              aria-selected={tab === item.key}
              aria-controls="report-sheet"
              className={["report-tab", tab === item.key ? "is-active" : ""].filter(Boolean).join(" ")}
              onClick={() => setTab(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="report-actions">
          <Button variant="outline" size="sm" icon={<RefreshCw aria-hidden="true" />} onClick={() => { setState({ kind: "loading" }); setReload((value) => value + 1); }}>
            Muat ulang
          </Button>
          {current?.csv.map((item) => (
            <a key={item.kind} className="button button-outline button-small" href={reportCsvUrl(item.kind)} download>
              <Download aria-hidden="true" />
              {item.label}
            </a>
          ))}
          <Button variant="primary" size="sm" icon={<Printer aria-hidden="true" />} disabled={!view} onClick={() => window.print()}>
            Cetak / simpan PDF
          </Button>
        </div>
      </div>

      {state.kind === "loading" ? (
        <div className="admin-panel" role="status">
          <span className="sr-only">Memuat laporan…</span>
          <Skeleton width="40%" height="1.5rem" />
          <Skeleton width="100%" height="12rem" />
        </div>
      ) : null}
      {state.kind === "error" ? <Alert tone="danger" title="Laporan tidak dapat dimuat">{state.message}</Alert> : null}

      {view ? (
        <article id="report-sheet" className="report-sheet" role="tabpanel" aria-labelledby={`report-tab-${tab}`}>
          <header className="report-head">
            <Image
              className="report-banner"
              src="/assets/logos/header.jpeg"
              alt={`${EVENT_NAME} — Mini Tournament & Funmatch, presented by Bidang VI Pemuda & Olahraga HIPMI PT UNJ`}
              width={4160}
              height={1040}
              sizes="(max-width: 64rem) 100vw, 64rem"
              loading="eager"
            />
            <h2 className="report-title">{current?.label}</h2>
            <p className="report-meta">
              Dicetak {stamp(view.generatedAt)} WIB · data per saat dicetak
            </p>
          </header>
          {tab === "minutes" ? <Minutes view={view} notes={notes} onNotes={setNotes} /> : null}
          {tab === "finance" ? <Finance view={view} /> : null}
          {tab === "attendance" ? <Attendance view={view} /> : null}
          {tab === "benefits" ? <Benefits view={view} /> : null}
        </article>
      ) : null}
    </div>
  );
}

function Minutes({ view, notes, onNotes }: { view: AdminReportView; notes: string; onNotes: (value: string) => void }) {
  const { schedule } = view.event;
  const totals = view.categories.reduce(
    (sum, row) => ({ registered: sum.registered + row.registered, confirmed: sum.confirmed + row.confirmed, checkedIn: sum.checkedIn + row.checkedIn }),
    { registered: 0, confirmed: 0, checkedIn: 0 }
  );
  return (
    <>
      <p className="report-text">
        Pada {schedule.startsAt ? `hari ${formatEventDay(schedule.startsAt)}, pukul ${formatEventHours(schedule)}` : "tanggal yang akan ditetapkan (TBA)"}, bertempat di{" "}
        {schedule.venue ?? "lokasi yang akan ditetapkan (TBA)"}
        {schedule.venueAddress ? `, ${schedule.venueAddress}` : ""}, telah dilaksanakan kegiatan <strong>{view.event.title}</strong> dengan rincian
        sebagai berikut.
      </p>
      <dl className="report-facts">
        <div>
          <dt>Technical meeting</dt>
          <dd>{formatMeeting(schedule)}</dd>
        </div>
        <div>
          <dt>Pendaftar</dt>
          <dd>{totals.registered}</dd>
        </div>
        <div>
          <dt>Peserta lunas</dt>
          <dd>{totals.confirmed}</dd>
        </div>
        <div>
          <dt>Peserta hadir</dt>
          <dd>{totals.checkedIn}</dd>
        </div>
        <div>
          <dt>Tamu hadir</dt>
          <dd>
            {view.guests.checkedIn} dari {view.guests.total}
          </dd>
        </div>
        <div>
          <dt>Pemasukan terverifikasi</dt>
          <dd>{formatRupiah(view.finance.verifiedIdr)}</dd>
        </div>
      </dl>
      <CategoryTable view={view} />
      {view.finance.refundCount > 0 ? (
        <p className="report-text">
          Terdapat {view.finance.refundCount} pendaftaran yang sudah membayar lalu dibatalkan ({formatRupiah(view.finance.refundIdr)}); pengembalian dana
          ditangani panitia secara manual.
        </p>
      ) : null}
      <div className="report-notes">
        <div className="report-screen-only">
          <TextAreaField
            label="Catatan kejadian (opsional)"
            rows={4}
            maxLength={2000}
            value={notes}
            onChange={(event) => onNotes(event.target.value)}
            hint="Ikut tercetak, tidak disimpan di server."
          />
        </div>
        <div className="report-print-only">
          <h3 className="report-subtitle">Catatan kejadian</h3>
          <p className="report-text report-pre">{notes.trim() || "Tidak ada catatan."}</p>
        </div>
      </div>
      <p className="report-text">Demikian berita acara ini dibuat dengan sebenar-benarnya untuk dipergunakan sebagaimana mestinya.</p>
      <Signatures />
    </>
  );
}

function CategoryTable({ view }: { view: AdminReportView }) {
  return (
    <div className="report-table-wrap">
      <table className="report-table">
        <caption>Rekap per kategori</caption>
        <thead>
          <tr>
            <th scope="col">Kategori</th>
            <th scope="col">Kuota</th>
            <th scope="col">Pendaftar</th>
            <th scope="col">Menunggu bayar</th>
            <th scope="col">Menunggu verifikasi</th>
            <th scope="col">Lunas</th>
            <th scope="col">Hadir</th>
            <th scope="col">Dibatalkan</th>
          </tr>
        </thead>
        <tbody>
          {view.categories.map((row) => (
            <tr key={row.type}>
              <th scope="row">{row.title}</th>
              <td>{row.quota}</td>
              <td>{row.registered}</td>
              <td>{row.awaitingPayment}</td>
              <td>{row.awaitingReview}</td>
              <td>{row.confirmed}</td>
              <td>{row.checkedIn}</td>
              <td>{row.cancelled}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Signatures() {
  return (
    <div className="report-signatures">
      {["Ketua Pelaksana", "Bendahara", "Perwakilan HIPMI PT UNJ"].map((role) => (
        <div key={role} className="report-signature">
          <p>{role}</p>
          <span className="report-signature-line" aria-hidden="true" />
          <p className="report-signature-name">(nama &amp; tanda tangan)</p>
        </div>
      ))}
    </div>
  );
}

function Finance({ view }: { view: AdminReportView }) {
  const { finance } = view;
  const transactions = view.participants.filter((row) => row.verifiedAt !== null || row.stage === "AWAITING_REVIEW");
  const refunds = view.participants.filter((row) => row.refundToHandle);
  return (
    <>
      <dl className="report-facts">
        <div>
          <dt>Pemasukan terverifikasi</dt>
          <dd>
            {formatRupiah(finance.verifiedIdr)} <small>({finance.verifiedCount} transaksi)</small>
          </dd>
        </div>
        <div>
          <dt>Harga tiket</dt>
          <dd>{formatRupiah(finance.ticketIdr)}</dd>
        </div>
        <div>
          <dt>Biaya admin</dt>
          <dd>{formatRupiah(finance.adminFeeIdr)}</dd>
        </div>
        <div>
          <dt>Perlu refund</dt>
          <dd>
            {formatRupiah(finance.refundIdr)} <small>({finance.refundCount})</small>
          </dd>
        </div>
        <div className="is-total">
          <dt>Bersih (setelah refund)</dt>
          <dd>{formatRupiah(finance.netIdr)}</dd>
        </div>
        <div>
          <dt>Menunggu verifikasi (belum dihitung)</dt>
          <dd>
            {formatRupiah(finance.pendingIdr)} <small>({finance.pendingCount})</small>
          </dd>
        </div>
      </dl>

      <div className="report-grid-2">
        <div className="report-table-wrap">
          <table className="report-table">
            <caption>Per kategori</caption>
            <thead>
              <tr>
                <th scope="col">Kategori</th>
                <th scope="col">Transaksi</th>
                <th scope="col">Nominal</th>
              </tr>
            </thead>
            <tbody>
              {finance.byCategory.map((row) => (
                <tr key={row.type}>
                  <th scope="row">{row.title}</th>
                  <td>{row.count}</td>
                  <td>{formatRupiah(row.amountIdr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="report-table-wrap">
          <table className="report-table">
            <caption>Per delegasi</caption>
            <thead>
              <tr>
                <th scope="col">Delegasi</th>
                <th scope="col">Transaksi</th>
                <th scope="col">Nominal</th>
              </tr>
            </thead>
            <tbody>
              {finance.byDelegation.map((row) => (
                <tr key={row.delegationType}>
                  <th scope="row">{DELEGATION[row.delegationType]}</th>
                  <td>{row.count}</td>
                  <td>{formatRupiah(row.amountIdr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {refunds.length > 0 ? (
        <div className="report-table-wrap">
          <table className="report-table">
            <caption>Sudah bayar lalu dibatalkan (refund ditangani manual)</caption>
            <thead>
              <tr>
                <th scope="col">No. registrasi</th>
                <th scope="col">Nama / tim</th>
                <th scope="col">Kategori</th>
                <th scope="col">Nominal</th>
                <th scope="col">Ref. bank</th>
              </tr>
            </thead>
            <tbody>
              {refunds.map((row) => (
                <tr key={row.publicRef}>
                  <td className="report-mono">{row.publicRef}</td>
                  <td>{row.name}</td>
                  <td>{row.category.title}</td>
                  <td>{formatRupiah(row.amountIdr)}</td>
                  <td>{row.bankReference ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="report-table-wrap">
        <table className="report-table">
          <caption>Rincian transaksi</caption>
          <thead>
            <tr>
              <th scope="col">No. registrasi</th>
              <th scope="col">Nama / tim</th>
              <th scope="col">Kategori</th>
              <th scope="col">Status</th>
              <th scope="col">Total</th>
              <th scope="col">Diverifikasi</th>
              <th scope="col">Ref. bank</th>
            </tr>
          </thead>
          <tbody>
            {transactions.length === 0 ? (
              <tr>
                <td colSpan={7}>Belum ada transaksi.</td>
              </tr>
            ) : (
              transactions.map((row) => (
                <tr key={row.publicRef}>
                  <td className="report-mono">{row.publicRef}</td>
                  <td>{row.name}</td>
                  <td>{row.category.title}</td>
                  <td>{row.refundToHandle ? "Lunas → dibatalkan" : row.verifiedAt ? "Lunas" : "Menunggu verifikasi"}</td>
                  <td>{formatRupiah(row.amountIdr)}</td>
                  <td>{row.verifiedAt ? `${stamp(row.verifiedAt)} · ${row.verifiedBy ?? "-"}` : "–"}</td>
                  <td>{row.bankReference ?? "–"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Signatures />
    </>
  );
}

function Attendance({ view }: { view: AdminReportView }) {
  const others = view.participants.filter((row) => row.stage !== "CONFIRMED" && row.stage !== "CHECKED_IN");
  return (
    <>
      <CategoryTable view={view} />
      {view.categories.map((category) => {
        const rows = view.participants.filter((row) => row.category.type === category.type && (row.stage === "CONFIRMED" || row.stage === "CHECKED_IN"));
        return (
          <div key={category.type} className="report-table-wrap">
            <table className="report-table report-attendance">
              <caption>
                Daftar hadir — {category.title} ({rows.length} lunas)
              </caption>
              <thead>
                <tr>
                  <th scope="col">No</th>
                  <th scope="col">No. registrasi</th>
                  <th scope="col">{category.type === "TOURNAMENT" ? "Tim / anggota" : "Nama"}</th>
                  <th scope="col">Delegasi</th>
                  <th scope="col">WhatsApp</th>
                  <th scope="col">Check-in</th>
                  <th scope="col">Paraf</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={7}>Belum ada peserta lunas.</td>
                  </tr>
                ) : (
                  rows.map((row, index) => <AttendanceRow key={row.publicRef} row={row} index={index} />)
                )}
              </tbody>
            </table>
          </div>
        );
      })}
      {others.length > 0 ? (
        <div className="report-table-wrap">
          <table className="report-table">
            <caption>Pendaftar lain (belum lunas / kedaluwarsa / dibatalkan)</caption>
            <thead>
              <tr>
                <th scope="col">No. registrasi</th>
                <th scope="col">Nama / tim</th>
                <th scope="col">Kategori</th>
                <th scope="col">Status</th>
                <th scope="col">Didaftarkan</th>
              </tr>
            </thead>
            <tbody>
              {others.map((row) => (
                <tr key={row.publicRef}>
                  <td className="report-mono">{row.publicRef}</td>
                  <td>{row.name}</td>
                  <td>{row.category.title}</td>
                  <td>{STAGE[row.stage]}</td>
                  <td>{stamp(row.registeredAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

function AttendanceRow({ row, index }: { row: ReportParticipantRow; index: number }) {
  return (
    <tr>
      <td>{index + 1}</td>
      <td className="report-mono">{row.publicRef}</td>
      <td>
        {row.name}
        {row.members.length > 0 ? <span className="report-sub">{row.members.join(" · ")}</span> : null}
      </td>
      <td>
        {DELEGATION[row.delegationType]}
        {row.institution ? <span className="report-sub">{row.institution}</span> : null}
      </td>
      <td>{row.whatsapp ? formatWhatsapp(row.whatsapp) : "–"}</td>
      <td>{row.checkInAt ? stamp(row.checkInAt) : "–"}</td>
      <td className="report-paraf" />
    </tr>
  );
}

function Benefits({ view }: { view: AdminReportView }) {
  return (
    <>
      <div className="report-table-wrap">
        <table className="report-table">
          <caption>Rekap benefit</caption>
          <thead>
            <tr>
              <th scope="col">Benefit</th>
              <th scope="col">Peserta</th>
              <th scope="col">Tamu</th>
              <th scope="col">Jumlah item</th>
            </tr>
          </thead>
          <tbody>
            {view.benefits.summary.length === 0 ? (
              <tr>
                <td colSpan={4}>Belum ada pengambilan benefit yang tercatat di sistem.</td>
              </tr>
            ) : (
              view.benefits.summary.map((row) => (
                <tr key={row.benefit}>
                  <th scope="row">{row.benefit}</th>
                  <td>{row.participants}</td>
                  <td>{row.guests}</td>
                  <td>{row.quantity}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {view.benefits.rows.length > 0 ? (
        <div className="report-table-wrap">
          <table className="report-table">
            <caption>Rincian pengambilan benefit</caption>
            <thead>
              <tr>
                <th scope="col">Jenis</th>
                <th scope="col">No. / kode</th>
                <th scope="col">Nama</th>
                <th scope="col">Benefit</th>
                <th scope="col">Jumlah</th>
                <th scope="col">Waktu · petugas</th>
              </tr>
            </thead>
            <tbody>
              {view.benefits.rows.map((row, index) => (
                <tr key={`${row.ref}-${row.benefit}-${index}`}>
                  <td>{row.subject === "GUEST" ? "Tamu" : "Peserta"}</td>
                  <td className="report-mono">{row.ref}</td>
                  <td>{row.name}</td>
                  <td>{row.benefit}</td>
                  <td>{row.quantity}</td>
                  <td>
                    {stamp(row.redeemedAt)} · {row.redeemedBy}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <div className="report-table-wrap">
        <table className="report-table">
          <caption>
            Tamu undangan ({view.guests.checkedIn} hadir dari {view.guests.total})
          </caption>
          <thead>
            <tr>
              <th scope="col">Kode undangan</th>
              <th scope="col">Nama</th>
              <th scope="col">Delegasi / keterangan</th>
              <th scope="col">Check-in</th>
            </tr>
          </thead>
          <tbody>
            {view.guests.rows.length === 0 ? (
              <tr>
                <td colSpan={4}>Belum ada tamu di guest list.</td>
              </tr>
            ) : (
              view.guests.rows.map((row) => (
                <tr key={row.invitationRef}>
                  <td className="report-mono">{row.invitationRef}</td>
                  <td>{row.name}</td>
                  <td>{row.delegationInfo ?? "–"}</td>
                  <td>{row.checkedInAt ? `${stamp(row.checkedInAt)} · ${row.checkedInBy ?? "-"}` : "Belum hadir"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
