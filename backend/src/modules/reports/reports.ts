/**
 * Reports (OWN-1208-2, owner decision 2026-12-08): berita acara, laporan keuangan, daftar hadir & rekap peserta,
 * rekap benefit & tamu. One server-side read of the latest event feeds both the printable pages and the CSV
 * exports, so the printed numbers and the spreadsheet always agree. Stages reuse the participant menu rule;
 * revenue counts verified (PAID) payments only, like the overview.
 */
import type {
  AdminReportView,
  ReportBenefitRow,
  ReportCategorySummary,
  ReportCsvKind,
  ReportFinance,
  ReportParticipantRow
} from "@hipmi/contracts";
import type { Database } from "../../infrastructure/prisma.js";
import { readSchedule, scheduleSelect } from "../event-settings/event-settings.js";
import { stageOf } from "../participants/participants.js";
import { registrationAmounts } from "../registrations/amounts.js";
import { toCsv } from "./csv.js";

const DELEGATION_LABEL = { HIPMI_PT: "HIPMI PT UNJ", EXTERNAL: "Eksternal" } as const;
const STAGE_LABEL = {
  AWAITING_PAYMENT: "Menunggu pembayaran",
  AWAITING_REVIEW: "Menunggu verifikasi",
  CONFIRMED: "Lunas",
  CHECKED_IN: "Hadir",
  EXPIRED: "Kedaluwarsa",
  CANCELLED: "Dibatalkan"
} as const;

const PAYMENT_LABEL: Record<string, string> = {
  PENDING_PAYMENT: "Belum bayar",
  PENDING_VERIFICATION: "Menunggu verifikasi",
  PAID: "Lunas (terverifikasi)",
  REJECTED: "Ditolak",
  FAILED: "Gagal",
  EXPIRED: "Kedaluwarsa",
  CANCELLED: "Dibatalkan",
  NEEDS_REVIEW: "Perlu ditinjau",
  REFUNDED: "Dikembalikan"
};

const wib = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }) : "";

export class ReportService {
  private readonly now: () => Date;

  constructor(
    private readonly db: Database,
    options: { now?: () => Date } = {}
  ) {
    this.now = options.now ?? (() => new Date());
  }

  async read(): Promise<AdminReportView | null> {
    const event = await this.db.event.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true, title: true, status: true, ...scheduleSelect } });
    if (!event) return null;
    const now = this.now();
    const [categories, registrations, redemptions, benefitLabels, guests] = await Promise.all([
      this.db.category.findMany({ where: { eventId: event.id }, orderBy: { type: "asc" }, select: { type: true, title: true, quota: true, priceIdr: true } }),
      this.db.registration.findMany({
        where: { eventId: event.id },
        orderBy: [{ category: { type: "asc" } }, { createdAt: "asc" }],
        select: {
          publicRef: true,
          status: true,
          teamName: true,
          contactName: true,
          email: true,
          whatsapp: true,
          delegationType: true,
          institution: true,
          priceSnapshotIdr: true,
          modeSnapshot: true,
          createdAt: true,
          reservationExpiresAt: true,
          category: { select: { type: true, title: true } },
          teamMembers: { orderBy: { sortOrder: "asc" }, select: { name: true } },
          paymentAttempts: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              status: true,
              amountIdr: true,
              confirmedAt: true,
              reviewedBy: { select: { email: true } },
              proofs: { where: { status: "APPROVED" }, take: 1, select: { verifiedBankReference: true } }
            }
          },
          ticket: { select: { attendance: { select: { id: true, checkedInAt: true, checkedInBy: { select: { email: true } } } } } }
        }
      }),
      this.db.benefitRedemption.findMany({
        where: { OR: [{ registration: { eventId: event.id } }, { guest: { eventId: event.id } }] },
        orderBy: { redeemedAt: "asc" },
        select: {
          subjectType: true,
          benefitKey: true,
          quantity: true,
          redeemedAt: true,
          redeemedBy: { select: { email: true } },
          registration: { select: { publicRef: true, teamName: true, contactName: true } },
          guest: { select: { invitationRef: true, name: true } }
        }
      }),
      this.db.categoryBenefit.findMany({ where: { category: { eventId: event.id } }, select: { benefitKey: true, label: true } }),
      this.db.guest.findMany({
        where: { eventId: event.id },
        orderBy: { name: "asc" },
        select: { invitationRef: true, name: true, delegationInfo: true, attendance: { select: { checkedInAt: true, checkedInBy: { select: { email: true } } } } }
      })
    ]);

    const participants: ReportParticipantRow[] = registrations.map((row) => {
      const latest = row.paymentAttempts[0];
      const paid = row.paymentAttempts.find((attempt) => attempt.status === "PAID");
      const amounts = registrationAmounts(row.priceSnapshotIdr, (paid ?? latest)?.amountIdr);
      const attendance = row.ticket?.attendance ?? null;
      return {
        publicRef: row.publicRef,
        category: row.category,
        name: row.teamName ?? row.contactName,
        contactName: row.contactName,
        members: row.teamMembers.map((member) => member.name),
        email: row.email,
        whatsapp: row.whatsapp,
        delegationType: row.delegationType,
        institution: row.institution,
        stage: stageOf({ status: row.status, reservationExpiresAt: row.reservationExpiresAt, paymentAttempts: row.paymentAttempts, ticket: row.ticket }, now),
        registeredAt: row.createdAt.toISOString(),
        paymentMode: row.modeSnapshot,
        paymentStatus: latest?.status ?? null,
        ...amounts,
        verifiedAt: paid?.confirmedAt?.toISOString() ?? null,
        verifiedBy: paid?.reviewedBy?.email ?? null,
        bankReference: paid?.proofs[0]?.verifiedBankReference ?? null,
        checkInAt: attendance?.checkedInAt.toISOString() ?? null,
        checkInBy: attendance?.checkedInBy.email ?? null,
        refundToHandle: row.status === "CANCELLED" && paid !== undefined
      };
    });

    const summary: ReportCategorySummary[] = categories.map((category) => {
      const rows = participants.filter((row) => row.category.type === category.type);
      const count = (stage: ReportParticipantRow["stage"]) => rows.filter((row) => row.stage === stage).length;
      return {
        ...category,
        registered: rows.length,
        awaitingPayment: count("AWAITING_PAYMENT"),
        awaitingReview: count("AWAITING_REVIEW"),
        confirmed: count("CONFIRMED") + count("CHECKED_IN"),
        checkedIn: count("CHECKED_IN"),
        expired: count("EXPIRED"),
        cancelled: count("CANCELLED")
      };
    });

    const labels = new Map(benefitLabels.map((row) => [row.benefitKey, row.label]));
    const benefitRows: ReportBenefitRow[] = redemptions.map((row) => ({
      subject: row.subjectType === "GUEST" ? "GUEST" : "PARTICIPANT",
      ref: row.registration?.publicRef ?? row.guest?.invitationRef ?? "",
      name: row.registration ? (row.registration.teamName ?? row.registration.contactName) : (row.guest?.name ?? ""),
      benefit: labels.get(row.benefitKey) ?? row.benefitKey,
      quantity: row.quantity,
      redeemedAt: row.redeemedAt.toISOString(),
      redeemedBy: row.redeemedBy.email
    }));
    const benefitSummary = [...new Set(benefitRows.map((row) => row.benefit))].map((benefit) => {
      const rows = benefitRows.filter((row) => row.benefit === benefit);
      return {
        benefit,
        participants: rows.filter((row) => row.subject === "PARTICIPANT").length,
        guests: rows.filter((row) => row.subject === "GUEST").length,
        quantity: rows.reduce((sum, row) => sum + row.quantity, 0)
      };
    });

    return {
      generatedAt: now.toISOString(),
      event: { title: event.title, status: event.status, schedule: readSchedule(event) },
      categories: summary,
      finance: financeOf(participants, categories),
      participants,
      benefits: { rows: benefitRows, summary: benefitSummary },
      guests: {
        rows: guests.map((guest) => ({
          invitationRef: guest.invitationRef,
          name: guest.name,
          delegationInfo: guest.delegationInfo,
          checkedInAt: guest.attendance?.checkedInAt.toISOString() ?? null,
          checkedInBy: guest.attendance?.checkedInBy.email ?? null
        })),
        total: guests.length,
        checkedIn: guests.filter((guest) => guest.attendance).length
      }
    };
  }

  /** CSV for one report; null when no event exists. */
  async csv(kind: ReportCsvKind): Promise<string | null> {
    const view = await this.read();
    if (!view) return null;
    switch (kind) {
      case "participants":
        return toCsv(
          ["No. registrasi", "Kategori", "Nama / tim", "Perwakilan", "Anggota", "Delegasi", "Instansi", "Email", "WhatsApp", "Status", "Didaftarkan (WIB)", "Check-in (WIB)", "Petugas check-in"],
          view.participants.map((row) => [
            row.publicRef,
            row.category.title,
            row.name,
            row.contactName,
            row.members.join(", "),
            DELEGATION_LABEL[row.delegationType],
            row.institution,
            row.email,
            row.whatsapp,
            STAGE_LABEL[row.stage],
            wib(row.registeredAt),
            wib(row.checkInAt),
            row.checkInBy
          ])
        );
      case "finance":
        return toCsv(
          ["No. registrasi", "Kategori", "Nama / tim", "Delegasi", "Metode", "Status bayar", "Status pendaftaran", "Harga tiket (Rp)", "Biaya admin (Rp)", "Total (Rp)", "Diverifikasi (WIB)", "Verifikator", "Referensi bank", "Perlu refund"],
          view.participants
            .filter((row) => row.paymentStatus !== null)
            .map((row) => [
              row.publicRef,
              row.category.title,
              row.name,
              DELEGATION_LABEL[row.delegationType],
              row.paymentMode === "MANUAL" ? "Transfer manual" : "Midtrans",
              PAYMENT_LABEL[row.paymentStatus ?? ""] ?? row.paymentStatus,
              STAGE_LABEL[row.stage],
              row.ticketPriceIdr,
              row.adminFeeIdr,
              row.amountIdr,
              wib(row.verifiedAt),
              row.verifiedBy,
              row.bankReference,
              row.refundToHandle
            ])
        );
      case "benefits":
        return toCsv(
          ["Jenis", "No. registrasi / undangan", "Nama", "Benefit", "Jumlah", "Diambil (WIB)", "Petugas"],
          view.benefits.rows.map((row) => [row.subject === "GUEST" ? "Tamu" : "Peserta", row.ref, row.name, row.benefit, row.quantity, wib(row.redeemedAt), row.redeemedBy])
        );
      case "guests":
        return toCsv(
          ["Kode undangan", "Nama", "Delegasi / keterangan", "Hadir", "Check-in (WIB)", "Petugas"],
          view.guests.rows.map((row) => [row.invitationRef, row.name, row.delegationInfo, row.checkedInAt !== null, wib(row.checkedInAt), row.checkedInBy])
        );
    }
  }
}

function financeOf(rows: ReportParticipantRow[], categories: Array<{ type: "TOURNAMENT" | "FUN_MATCH"; title: string }>): ReportFinance {
  const paid = rows.filter((row) => row.verifiedAt !== null);
  const pending = rows.filter((row) => row.stage === "AWAITING_REVIEW");
  const refunds = rows.filter((row) => row.refundToHandle);
  const sum = (list: ReportParticipantRow[], pick: (row: ReportParticipantRow) => number = (row) => row.amountIdr) => list.reduce((total, row) => total + pick(row), 0);
  const verifiedIdr = sum(paid);
  const refundIdr = sum(refunds);
  return {
    verifiedIdr,
    verifiedCount: paid.length,
    ticketIdr: sum(paid, (row) => row.ticketPriceIdr),
    adminFeeIdr: sum(paid, (row) => row.adminFeeIdr),
    byCategory: categories.map((category) => {
      const list = paid.filter((row) => row.category.type === category.type);
      return { type: category.type, title: category.title, count: list.length, amountIdr: sum(list) };
    }),
    byDelegation: (["HIPMI_PT", "EXTERNAL"] as const).map((delegationType) => {
      const list = paid.filter((row) => row.delegationType === delegationType);
      return { delegationType, count: list.length, amountIdr: sum(list) };
    }),
    pendingIdr: sum(pending),
    pendingCount: pending.length,
    refundIdr,
    refundCount: refunds.length,
    netIdr: verifiedIdr - refundIdr
  };
}
