import type { EventScheduleView, PublicEventView } from "@hipmi/contracts";
import { PREVIEW_MODE } from "./preview";

const JAKARTA = "Asia/Jakarta";

export const EMPTY_SCHEDULE: EventScheduleView = { startsAt: null, endsAt: null, venue: null, venueAddress: null, venueMapsUrl: null, technicalMeetingAt: null, confirmed: false };

/**
 * Client Review Mode has no backend: it shows the organizer's working placeholder date
 * (Sabtu 12 Desember 2026, 15.00–21.00 WIB), always flagged "subject to change".
 * Normal mode only ever shows what admins saved in Pengaturan acara.
 */
const PREVIEW_SCHEDULE: EventScheduleView = {
  startsAt: "2026-12-12T15:00:00+07:00",
  endsAt: "2026-12-12T21:00:00+07:00",
  venue: null,
  venueAddress: null,
  venueMapsUrl: null,
  technicalMeetingAt: null,
  confirmed: false
};

export function scheduleOf(view: PublicEventView): EventScheduleView {
  if (PREVIEW_MODE) return PREVIEW_SCHEDULE;
  return (view.published ? view.event.schedule : view.schedule) ?? EMPTY_SCHEDULE;
}

/** "Sabtu, 12 Desember 2026" */
export const formatEventDay = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: JAKARTA });

/** "15.00" */
export const formatEventTime = (iso: string) => new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: JAKARTA });

/** "15.00–21.00 WIB" / "15.00 WIB" / "TBA" */
export function formatEventHours(schedule: EventScheduleView): string {
  if (!schedule.startsAt) return "TBA";
  return `${formatEventTime(schedule.startsAt)}${schedule.endsAt ? `–${formatEventTime(schedule.endsAt)}` : ""} WIB`;
}

/** "Jumat, 11 Desember 2026 · 19.00 WIB" or TBA. */
export const formatMeeting = (schedule: EventScheduleView) =>
  schedule.technicalMeetingAt ? `${formatEventDay(schedule.technicalMeetingAt)} · ${formatEventTime(schedule.technicalMeetingAt)} WIB` : "TBA";

/** "12.12.2026" for the sporty band. */
export function formatEventStamp(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: JAKARTA }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}.${get("month")}.${get("year")}`;
}

/** Shown under any placeholder date. */
export const TENTATIVE_NOTE = "Jadwal dapat berubah. Tanggal final diumumkan resmi melalui situs ini dan email peserta.";
