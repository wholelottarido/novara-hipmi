"use client";

import type { RegistrationTicketView } from "@hipmi/contracts";
import { CalendarDays, Download, MapPin, Printer, ScanLine, Users } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Skeleton } from "@/components/ui/feedback";
import { TENTATIVE_NOTE, formatEventDay, formatEventHours, formatMeeting } from "@/lib/event-schedule";
import { fetchMyTicket } from "@/lib/registrations";
import { VenueLink } from "@/components/venue-link";

type State = { kind: "loading" } | { kind: "ready"; ticket: RegistrationTicketView; qr: string } | { kind: "error"; message: string };

/** E-ticket with the attendance QR (F07-T02). The QR holds an opaque token only. */
export function TicketCard() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    void fetchMyTicket(controller.signal).then(async (result) => {
      if (controller.signal.aborted) return;
      if (!result.ok) {
        setState({ kind: "error", message: result.message });
        return;
      }
      // High error correction + quiet zone: scannable from a phone screen or a printout.
      const qr = await QRCode.toDataURL(result.data.payload, { errorCorrectionLevel: "M", margin: 2, width: 560, color: { dark: "#101828", light: "#ffffff" } });
      if (!controller.signal.aborted) setState({ kind: "ready", ticket: result.data, qr });
    });
    return () => controller.abort();
  }, []);

  if (state.kind === "loading") {
    return (
      <div className="eticket" role="status">
        <span className="sr-only">Memuat tiket…</span>
        <Skeleton width="60%" height="1.5rem" />
        <Skeleton width="16rem" height="16rem" />
      </div>
    );
  }
  if (state.kind === "error") {
    return <Alert tone="warning" title="Tiket belum bisa ditampilkan">{state.message}</Alert>;
  }

  const { ticket, qr } = state;
  return (
    <section className="eticket" aria-labelledby="eticket-title">
      <div className="eticket-head">
        <p className="eyebrow">{ticket.event.title}</p>
        <h2 id="eticket-title" className="eticket-title">
          {ticket.category.title}
        </h2>
      </div>
      <div className="eticket-qr">
        {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL, must stay crisp and not be optimized */}
        <img src={qr} alt={`QR tiket ${ticket.publicRef}`} width={280} height={280} />
      </div>
      <p className="eticket-ref">{ticket.publicRef}</p>
      <div className="eticket-holder">
        <p className="eticket-name">{ticket.holder}</p>
        {ticket.members.length ? <p className="eticket-members">{ticket.members.join(" · ")}</p> : null}
      </div>
      <dl className="eticket-when">
        <div>
          <dt><CalendarDays aria-hidden="true" /> Jadwal</dt>
          <dd>
            {ticket.event.schedule.startsAt ? formatEventDay(ticket.event.schedule.startsAt) : "TBA"}
            {ticket.event.schedule.startsAt ? <span>{formatEventHours(ticket.event.schedule)}</span> : null}
          </dd>
        </div>
        <div>
          <dt><MapPin aria-hidden="true" /> Venue</dt>
          <dd><VenueLink schedule={ticket.event.schedule} address /></dd>
        </div>
        <div className="eticket-when-wide">
          <dt><Users aria-hidden="true" /> Technical meeting</dt>
          <dd>{formatMeeting(ticket.event.schedule)}</dd>
        </div>
      </dl>
      {ticket.event.schedule.startsAt && !ticket.event.schedule.confirmed ? <p className="eticket-tentative">{TENTATIVE_NOTE}</p> : null}
      <p className="eticket-note">
        <ScanLine aria-hidden="true" />
        Tunjukkan QR ini ke panitia saat check-in. {ticket.category.type === "TOURNAMENT" ? "Satu QR untuk satu tim." : "Satu QR untuk satu peserta."} Jangan bagikan ke orang lain.
      </p>
      <div className="eticket-actions">
        <a className="button button-blue" href={qr} download={`tiket-${ticket.publicRef}.png`}>
          <Download aria-hidden="true" /> Unduh QR
        </a>
        <Button variant="outline" icon={<Printer aria-hidden="true" />} onClick={() => window.print()}>
          Cetak tiket
        </Button>
      </div>
    </section>
  );
}
