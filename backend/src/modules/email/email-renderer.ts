/**
 * Email content (F07-T03). Rendered at send time from the CURRENT database state, so an email that is no longer
 * true (e.g. a ticket revoked after approval, a rejection already fixed) is skipped instead of being sent.
 * Every participant-supplied value is HTML-escaped. Links open "Tiket saya" with the private access token.
 */
import { readFileSync } from "node:fs";
import QRCode from "qrcode";
import { FOLLOW_ACCOUNTS, type EventScheduleView } from "@hipmi/contracts";
import type { Database } from "../../infrastructure/prisma.js";
import { readEventExtras, readSchedule, scheduleSelect } from "../event-settings/event-settings.js";
import { registrationAmounts } from "../registrations/amounts.js";
import { guestPayload, ticketPayload, type TicketCrypto } from "../tickets/ticket-crypto.js";
import type { MailMessage } from "./mail-transport.js";

export type RenderResult = { message: MailMessage } | { skip: string };

/**
 * Official event banner (organizer artwork, 1200×300 JPEG resized from frontend/public/assets/logos/header.jpeg),
 * embedded inline (cid) so it shows without loading remote images. Path works from src/ and dist/.
 */
const HEADER_CID = "event-header";
let headerImage: Buffer | null | undefined;
function emailHeader(): Buffer | null {
  if (headerImage === undefined) {
    try {
      headerImage = readFileSync(new URL("../../../assets/email-header.jpg", import.meta.url));
    } catch {
      headerImage = null; // Missing asset: send without the banner rather than failing the email.
    }
  }
  return headerImage;
}
const HEADER_ALT = "HIPMI Beyond the Court: Mini Tournament &amp; Funmatch";

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const rupiah = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const wib = (date: Date) => `${date.toLocaleString("id-ID", { dateStyle: "full", timeStyle: "short", timeZone: "Asia/Jakarta" })} WIB`;

const JAKARTA = "Asia/Jakarta";
const dayLabel = (date: Date) => date.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: JAKARTA });
const timeLabel = (date: Date) => date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: JAKARTA });

/** "Sabtu, 12 Desember 2026 · 15.00–21.00 WIB", or TBA. */
export function scheduleText(schedule: EventScheduleView): { when: string; venue: string; meeting: string; tentative: boolean } {
  const start = schedule.startsAt ? new Date(schedule.startsAt) : null;
  const end = schedule.endsAt ? new Date(schedule.endsAt) : null;
  const when = start ? `${dayLabel(start)} · ${timeLabel(start)}${end ? `–${timeLabel(end)}` : ""} WIB` : "TBA";
  const meetingAt = schedule.technicalMeetingAt ? new Date(schedule.technicalMeetingAt) : null;
  const meeting = meetingAt ? `${dayLabel(meetingAt)} · ${timeLabel(meetingAt)} WIB` : "TBA";
  return { when, venue: schedule.venue ?? "TBA", meeting, tentative: Boolean(start) && !schedule.confirmed };
}

function scheduleRows(schedule: EventScheduleView, options: { meeting?: boolean } = {}): Array<[string, string]> {
  const text = scheduleText(schedule);
  const note = text.tentative ? `<br><span style="font-weight:400;color:#5b6475">Jadwal dapat berubah. Perubahan akan diinformasikan melalui email dan situs resmi.</span>` : "";
  return [
    ["Jadwal acara", `${escapeHtml(text.when)}${note}`],
    ["Venue", escapeHtml(text.venue)],
    ...(options.meeting ? ([["Technical meeting", escapeHtml(text.meeting)]] as Array<[string, string]>) : [])
  ];
}

const scheduleLine = (schedule: EventScheduleView, options: { meeting?: boolean } = {}) => {
  const text = scheduleText(schedule);
  return `Jadwal: ${text.when}${text.tentative ? " (dapat berubah)" : ""}. Venue: ${text.venue}.${options.meeting ? ` Technical meeting: ${text.meeting}.` : ""}`;
};

export interface Frame {
  preheader: string;
  /** Small lime label above the headline, e.g. "TIKET RESMI". */
  eyebrow: string;
  /** Uppercase display headline, website style (e.g. "TIKETMU SIAP."). */
  headline: string;
  intro: string;
  rows: Array<[string, string]>;
  body?: string;
  button?: { label: string; href: string };
  footer: string;
}

const DISPLAY = "'Archivo Black','Arial Black',Impact,Arial,sans-serif";
const BODY = "'DM Sans',Arial,Helvetica,sans-serif";

/**
 * Table-based layout (email clients ignore most modern CSS) mirroring the website's Option B look:
 * official event banner (inline image), electric-blue hero with lime eyebrow and an uppercase display
 * headline, lime CTA with ink text (like the site's "Daftar" button), ink footer.
 */
export function layout(frame: Frame): string {
  const rows = frame.rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:12px 0;border-bottom:1px solid #e4e7ec;color:#5b6475;font:400 13px/1.4 ${BODY};text-transform:uppercase;letter-spacing:1px;width:42%;vertical-align:top">${escapeHtml(label)}</td><td style="padding:12px 0;border-bottom:1px solid #e4e7ec;color:#101828;font:700 15px/1.45 ${BODY};vertical-align:top">${value}</td></tr>`
    )
    .join("");
  const button = frame.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 4px"><tr><td style="background:#d0f544;border:2px solid #101828;border-bottom-width:5px;border-radius:6px">
<a href="${escapeHtml(frame.button.href)}" style="display:inline-block;padding:14px 26px;color:#101828;text-decoration:none;font:700 16px/1 ${BODY}">${escapeHtml(frame.button.label)} &#8599;</a></td></tr></table>`
    : "";
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">
<title>${escapeHtml(frame.headline)}</title>
<link href="https://fonts.googleapis.com/css2?family=Archivo+Black&family=DM+Sans:wght@400;700&display=swap" rel="stylesheet"></head>
<body style="margin:0;padding:0;background:#f5f6f2;color:#101828;font-family:${BODY}">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(frame.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f6f2"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
<tr><td style="background:#1f2a8f;border-radius:12px 12px 0 0;overflow:hidden;font-size:0;line-height:0">
  ${emailHeader() ? `<img src="cid:${HEADER_CID}" width="600" alt="${HEADER_ALT}" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:12px 12px 0 0;color:#ffffff;font:900 20px/1.3 ${DISPLAY}">` : `<p style="margin:0;padding:22px 28px;font:900 20px/1.2 ${DISPLAY};color:#ffffff">HIPMI BEYOND THE COURT</p>`}
</td></tr>
<tr><td style="background:#233bc5;padding:34px 28px 30px;border-bottom:6px solid #d0f544">
  <p style="margin:0 0 12px;font:700 12px/1 ${BODY};letter-spacing:3px;text-transform:uppercase;color:#d0f544">&#9472;&#9472; ${escapeHtml(frame.eyebrow)}</p>
  <h1 style="margin:0;font:900 36px/1 ${DISPLAY};text-transform:uppercase;letter-spacing:-0.5px;color:#ffffff">${escapeHtml(frame.headline)}</h1>
</td></tr>
<tr><td style="background:#ffffff;padding:28px">
  <p style="margin:0 0 20px;font:400 16px/1.6 ${BODY};color:#101828">${frame.intro}</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:2px solid #101828">${rows}</table>
  ${frame.body ?? ""}
  ${button}
  <p style="margin:24px 0 0;font:400 13px/1.6 ${BODY};color:#5b6475">${frame.footer}</p>
</td></tr>
<tr><td style="background:#101828;padding:22px 28px;border-radius:0 0 12px 12px">
  <p style="margin:0;font:900 16px/1 ${DISPLAY};color:#ffffff;letter-spacing:-0.2px">HIPMI BEYOND THE COURT</p>
  <p style="margin:8px 0 0;font:400 12px/1.6 ${BODY};color:#c3cadb">&copy; 2026 HIPMI PT UNJ &times; Novara. Email otomatis &mdash; jangan balas email ini untuk mengirim bukti pembayaran.</p>
</td></tr>
</table></td></tr></table></body></html>`;
}

const lookupHint = (publicRef: string) =>
  `Kamu juga bisa membuka menu <b>Tiket Saya</b> di situs lalu memasukkan nomor pendaftaran <b>${escapeHtml(publicRef)}</b> dan email ini.`;

export class EmailRenderer {
  constructor(
    private readonly db: Database,
    private readonly options: {
      siteUrl: string;
      accessTokenFor: (idempotencyKey: string) => string;
      tickets: TicketCrypto;
      /** Organizer addresses for ADMIN_PAYMENT_NOTIFICATION (OWN-1209-2). */
      adminNotifyEmails?: string[];
    }
  ) {}

  async render(row: { id: string; kind: string; registrationId: string | null; guestId: string | null }): Promise<RenderResult> {
    const result = await this.renderContent(row);
    const header = emailHeader();
    if (!("message" in result) || !header) return result;
    return { message: { ...result.message, attachments: [...result.message.attachments, { filename: "hipmi-beyond-the-court.jpg", content: header, contentType: "image/jpeg", cid: HEADER_CID }] } };
  }

  private async renderContent(row: { id: string; kind: string; registrationId: string | null; guestId: string | null }): Promise<RenderResult> {
    if (row.kind === "GUEST_INVITATION") return row.guestId ? this.renderGuest(row.id, row.guestId) : { skip: "tamu tidak ditemukan" };
    if (!row.registrationId) return { skip: "penerima tidak ditemukan" };
    const registration = await this.db.registration.findUnique({
      where: { id: row.registrationId },
      select: {
        publicRef: true,
        status: true,
        email: true,
        contactName: true,
        teamName: true,
        delegationType: true,
        institution: true,
        idempotencyKey: true,
        priceSnapshotIdr: true,
        reservationExpiresAt: true,
        event: { select: { title: true, ...scheduleSelect } },
        category: { select: { title: true, type: true } },
        teamMembers: { select: { name: true }, orderBy: { sortOrder: "asc" } },
        ticket: { select: { status: true, encryptedToken: true } },
        paymentAttempts: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { status: true, amountIdr: true, proofs: { orderBy: { version: "desc" }, take: 1, select: { status: true, rejectionReason: true, version: true, uploadedAt: true } } }
        }
      }
    });
    if (!registration) return { skip: "registrasi tidak ditemukan" };
    const link = registration.idempotencyKey
      ? `${this.options.siteUrl.replace(/\/$/, "")}/tiket#akses=${this.options.accessTokenFor(registration.idempotencyKey)}`
      : `${this.options.siteUrl.replace(/\/$/, "")}/tiket`;
    const holder = registration.teamName ?? registration.contactName;
    const reference = `${row.kind.toLowerCase()}-${row.id.slice(0, 8)}`;
    const schedule = readSchedule(registration.event);
    const baseRows: Array<[string, string]> = [
      ["Nomor pendaftaran", `<span style="font:900 16px/1 ${DISPLAY};letter-spacing:1.5px;color:#233bc5">${escapeHtml(registration.publicRef)}</span>`],
      ["Kategori", escapeHtml(registration.category.title)],
      [registration.teamName ? "Tim" : "Nama", escapeHtml(holder)]
    ];

    if (row.kind === "ADMIN_PAYMENT_NOTIFICATION") {
      const recipients = this.options.adminNotifyEmails ?? [];
      if (recipients.length === 0) return { skip: "ADMIN_NOTIFY_EMAILS belum diisi" };
      const attempt = registration.paymentAttempts[0];
      const proof = attempt?.proofs[0];
      // Reviewed before the worker got to it: nothing left for the organizers to do.
      if (!attempt || attempt.status !== "PENDING_VERIFICATION" || proof?.status !== "PENDING") return { skip: "bukti sudah ditinjau" };
      const delegation = registration.delegationType === "HIPMI_PT" ? "HIPMI PT UNJ" : "Eksternal";
      const adminLink = `${this.options.siteUrl.replace(/\/$/, "")}/admin/payments`;
      return {
        message: {
          to: recipients.join(", "),
          reference,
          subject: `Bukti transfer masuk — ${registration.publicRef} (${registration.category.title})`,
          html: layout({
            preheader: `${rupiah(attempt.amountIdr)} menunggu verifikasi panitia.`,
            eyebrow: "Notifikasi panitia",
            headline: "Bukti transfer masuk.",
            intro: "Ada bukti transfer baru yang menunggu verifikasi. Cocokkan dengan mutasi rekening/QRIS sebelum menyetujui.",
            rows: [
              ...baseRows,
              ["Delegasi", escapeHtml(registration.institution ? `${delegation} · ${registration.institution}` : delegation)],
              ["Nominal", `<span style="font:900 20px/1 ${DISPLAY};color:#233bc5">${rupiah(attempt.amountIdr)}</span>`],
              ["Unggahan", `Bukti ke-${proof.version} · ${escapeHtml(wib(proof.uploadedAt))}`]
            ],
            button: { label: "Buka verifikasi pembayaran", href: adminLink },
            footer: "Email otomatis untuk panitia. File bukti tidak dilampirkan; buka menu Pembayaran di admin (perlu login)."
          }),
          text: `Bukti transfer masuk: ${registration.publicRef} (${registration.category.title}), ${rupiah(attempt.amountIdr)}, bukti ke-${proof.version}. Verifikasi: ${adminLink}`,
          attachments: []
        }
      };
    }

    if (row.kind === "REGISTRATION_CONFIRMATION") {
      const deadline = registration.reservationExpiresAt;
      const amounts = registrationAmounts(registration.priceSnapshotIdr, registration.paymentAttempts[0]?.amountIdr);
      const feeRows: Array<[string, string]> = amounts.adminFeeIdr > 0
        ? [["Harga tiket", rupiah(amounts.ticketPriceIdr)], ["Biaya admin", rupiah(amounts.adminFeeIdr)]]
        : [];
      return {
        message: {
          to: registration.email,
          reference,
          subject: `Pendaftaran ${registration.publicRef} diterima — selesaikan pembayaran`,
          html: layout({
            preheader: `Selesaikan pembayaran sebelum ${deadline ? wib(deadline) : "batas waktu"}.`,
            eyebrow: "Pendaftaran diterima",
            headline: "Satu langkah lagi.",
            intro: `Halo ${escapeHtml(registration.contactName)}, pendaftaranmu untuk <b>${escapeHtml(registration.event.title)}</b> sudah kami terima. Slot baru menjadi milikmu setelah bukti transfer diunggah, jadi selesaikan pembayaran secepatnya sebelum batas waktu.<br><br><b>Syarat:</b> follow Instagram ${FOLLOW_ACCOUNTS.map((account) => `<a href="${account.url}" style="color:#233bc5">${account.handle}</a>`).join(" dan ")}, lalu unggah screenshot-nya di halaman status sebelum mengunggah bukti transfer.`,
            rows: [
              ...baseRows,
              ...feeRows,
              ["Total bayar", `<span style="font:900 20px/1 ${DISPLAY};color:#233bc5">${rupiah(amounts.amountIdr)}</span>`],
              ["Bayar sebelum", deadline ? escapeHtml(wib(deadline)) : "-"],
              ...scheduleRows(schedule, { meeting: true })
            ],
            button: { label: "Lihat instruksi & unggah bukti", href: link },
            footer: `${lookupHint(registration.publicRef)}<br><br>Email ini masuk folder Spam? Tandai <b>Bukan spam</b> agar email tiket QR nanti masuk ke Kotak Masuk.`
          }),
          text: `Pendaftaran ${registration.publicRef} diterima. Total ${rupiah(amounts.amountIdr)}${amounts.adminFeeIdr > 0 ? ` (tiket ${rupiah(amounts.ticketPriceIdr)} + biaya admin ${rupiah(amounts.adminFeeIdr)})` : ""}. Bayar sebelum ${deadline ? wib(deadline) : "-"}. ${scheduleLine(schedule, { meeting: true })} Instruksi & unggah bukti: ${link} Bila email ini masuk Spam, tandai Bukan spam agar email tiket masuk ke Kotak Masuk.`,
          attachments: []
        }
      };
    }

    if (row.kind === "PAYMENT_REJECTED") {
      const proof = registration.paymentAttempts[0]?.proofs[0];
      if (registration.status !== "PENDING" || proof?.status !== "REJECTED") return { skip: "penolakan sudah tidak berlaku" };
      return {
        message: {
          to: registration.email,
          reference,
          subject: `Bukti pembayaran ${registration.publicRef} perlu diperbaiki`,
          html: layout({
            preheader: "Unggah bukti pembayaran yang benar sebelum batas waktu.",
            eyebrow: "Perlu tindakan",
            headline: "Bukti perlu diperbaiki.",
            intro: `Halo ${escapeHtml(registration.contactName)}, panitia belum bisa menerima bukti pembayaranmu.`,
            rows: [
              ...baseRows,
              ["Alasan", escapeHtml(proof.rejectionReason ?? "-")],
              ["Batas unggah ulang", registration.reservationExpiresAt ? escapeHtml(wib(registration.reservationExpiresAt)) : "-"]
            ],
            button: { label: "Unggah bukti yang benar", href: link },
            footer: lookupHint(registration.publicRef)
          }),
          text: `Bukti pembayaran ${registration.publicRef} ditolak: ${proof.rejectionReason ?? "-"}. Unggah ulang: ${link}`,
          attachments: []
        }
      };
    }

    if (row.kind === "TICKET_DELIVERY" || row.kind === "TICKET_RESEND") {
      if (registration.status !== "CONFIRMED" || registration.ticket?.status !== "ISSUED") return { skip: "tiket tidak lagi berlaku" };
      const payload = ticketPayload(this.options.tickets.decrypt(registration.ticket.encryptedToken));
      const qr = await QRCode.toBuffer(payload, { errorCorrectionLevel: "M", margin: 2, width: 480, color: { dark: "#101828", light: "#ffffff" } });
      const members = registration.teamMembers.length ? `<br><span style="font-weight:400;color:#5b6475">${registration.teamMembers.map((member) => escapeHtml(member.name)).join(" · ")}</span>` : "";
      const rows = [...baseRows.map(([label, value]): [string, string] => (label === "Tim" ? [label, value + members] : [label, value])), ...scheduleRows(schedule, { meeting: true })];
      const groupUrl = readEventExtras(registration.event.publishedContent).whatsappGroups[registration.category.type];
      const groupBlock = groupUrl
        ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0 0"><tr><td style="border:2px solid #233bc5;border-radius:10px;padding:16px">
<p style="margin:0 0 6px;font:700 15px/1.4 ${BODY};color:#101828">Gabung grup WhatsApp peserta</p>
<p style="margin:0 0 10px;font:400 14px/1.5 ${BODY};color:#5b6475">Info teknis, jadwal, dan pengumuman panitia dibagikan di grup ini.</p>
<a href="${escapeHtml(groupUrl)}" style="font:700 15px/1.4 ${BODY};color:#233bc5">${escapeHtml(groupUrl)}</a>
</td></tr></table>`
        : "";
      return {
        message: {
          to: registration.email,
          reference,
          subject: `Tiket ${registration.event.title} — ${registration.publicRef}`,
          html: layout({
            preheader: "Pembayaran terverifikasi. Tunjukkan QR ini saat check-in.",
            eyebrow: "Pembayaran terverifikasi",
            headline: "Tiketmu siap.",
            intro: `Halo ${escapeHtml(registration.contactName)}, pembayaranmu sudah diverifikasi panitia. Tunjukkan QR di bawah ke panitia saat check-in.`,
            rows,
            body: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0 0"><tr><td align="center" style="background:#233bc5;border-radius:10px;padding:24px 16px">
<p style="margin:0 0 14px;font:700 12px/1 ${BODY};letter-spacing:3px;text-transform:uppercase;color:#d0f544">Tunjukkan saat check-in</p>
<img src="cid:ticket-qr" width="232" height="232" alt="QR tiket ${escapeHtml(registration.publicRef)}" style="display:block;border:8px solid #d0f544;border-radius:8px;background:#ffffff">
<p style="margin:14px 0 0;font:900 20px/1 ${DISPLAY};letter-spacing:2px;color:#ffffff">${escapeHtml(registration.publicRef)}</p>
<p style="margin:8px 0 0;font:400 13px/1.5 ${BODY};color:#e4e7ff">${registration.category.type === "TOURNAMENT" ? "Satu QR untuk satu tim." : "Satu QR untuk satu peserta."} Jangan bagikan QR ini.</p>
</td></tr></table>${groupBlock}`,
            button: { label: "Buka tiket", href: link },
            footer: lookupHint(registration.publicRef)
          }),
          text: `Pembayaran ${registration.publicRef} diterima. ${scheduleLine(schedule, { meeting: true })} Buka tiket QR: ${link}${groupUrl ? ` Grup WhatsApp peserta: ${groupUrl}` : ""}`,
          attachments: [{ filename: `tiket-${registration.publicRef}.png`, content: qr, contentType: "image/png", cid: "ticket-qr" }]
        }
      };
    }

    if (row.kind === "PAYMENT_APPROVED") return { skip: "digabung dengan email tiket" };
    return { skip: `jenis email ${row.kind} belum dipakai` };
  }

  /** QR invitation for a guest-list entry. Identity is still verified at the door (the QR only finds the guest). */
  private async renderGuest(rowId: string, guestId: string): Promise<RenderResult> {
    const guest = await this.db.guest.findUnique({
      where: { id: guestId },
      select: { name: true, email: true, invitationRef: true, delegationInfo: true, encryptedInviteToken: true, event: { select: { title: true, ...scheduleSelect } }, attendance: { select: { id: true } } }
    });
    if (!guest) return { skip: "tamu sudah dihapus" };
    if (guest.attendance) return { skip: "tamu sudah check-in" };
    if (!guest.email || !guest.encryptedInviteToken) return { skip: "tamu belum punya email/undangan" };
    const payload = guestPayload(this.options.tickets.decrypt(guest.encryptedInviteToken));
    const qr = await QRCode.toBuffer(payload, { errorCorrectionLevel: "M", margin: 2, width: 480, color: { dark: "#101828", light: "#ffffff" } });
    const rows: Array<[string, string]> = [
      ["Kode undangan", `<span style="font:900 16px/1 ${DISPLAY};letter-spacing:1.5px;color:#233bc5">${escapeHtml(guest.invitationRef)}</span>`],
      ["Nama", escapeHtml(guest.name)],
      ...(guest.delegationInfo ? ([["Delegasi / instansi", escapeHtml(guest.delegationInfo)]] as Array<[string, string]>) : []),
      ...scheduleRows(readSchedule(guest.event))
    ];
    return {
      message: {
        to: guest.email,
        reference: `guest_invitation-${rowId.slice(0, 8)}`,
        subject: `Undangan ${guest.event.title} — ${guest.invitationRef}`,
        html: layout({
          preheader: "Tunjukkan QR undangan ini dan kartu identitas saat datang.",
          eyebrow: "Undangan resmi",
          headline: "Kamu diundang.",
          intro: `Halo ${escapeHtml(guest.name)}, kamu terdaftar sebagai tamu undangan <b>${escapeHtml(guest.event.title)}</b>. Tunjukkan QR ini kepada panitia saat datang.`,
          rows,
          body: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0 0"><tr><td align="center" style="background:#233bc5;border-radius:10px;padding:24px 16px">
<p style="margin:0 0 14px;font:700 12px/1 ${BODY};letter-spacing:3px;text-transform:uppercase;color:#d0f544">QR undangan tamu</p>
<img src="cid:guest-qr" width="232" height="232" alt="QR undangan ${escapeHtml(guest.invitationRef)}" style="display:block;border:8px solid #d0f544;border-radius:8px;background:#ffffff">
<p style="margin:14px 0 0;font:900 20px/1 ${DISPLAY};letter-spacing:2px;color:#ffffff">${escapeHtml(guest.invitationRef)}</p>
<p style="margin:8px 0 0;font:400 13px/1.5 ${BODY};color:#e4e7ff">Bawa kartu identitas: panitia tetap mencocokkan identitas saat check-in. Undangan ini khusus untukmu, jangan diteruskan.</p>
</td></tr></table>`,
          footer: "Kalau kamu merasa tidak seharusnya menerima undangan ini, abaikan email ini."
        }),
        text: `Undangan ${guest.event.title}. Kode undangan ${guest.invitationRef}. ${scheduleLine(readSchedule(guest.event))} Tunjukkan QR terlampir dan kartu identitas saat datang.`,
        attachments: [{ filename: `undangan-${guest.invitationRef}.png`, content: qr, contentType: "image/png", cid: "guest-qr" }]
      }
    };
  }
}
