import { ExternalLink } from "lucide-react";
import type { EventScheduleView } from "@hipmi/contracts";

/**
 * Venue name; links to Google Maps (new tab) when the organizer saved a Maps link.
 * The backend only returns https Google Maps URLs, so the href is safe to render.
 */
export function VenueLink({ schedule, fallback = "TBA", address = false }: { schedule: EventScheduleView; fallback?: string; address?: boolean }) {
  if (!schedule.venue) return <>{fallback}</>;
  const name = schedule.venueMapsUrl ? (
    <a className="venue-link" href={schedule.venueMapsUrl} target="_blank" rel="noopener noreferrer">
      {schedule.venue}
      <ExternalLink aria-hidden="true" />
      <span className="sr-only"> (buka di Google Maps)</span>
    </a>
  ) : (
    schedule.venue
  );
  return (
    <>
      {name}
      {address && schedule.venueAddress ? <span className="venue-address">{schedule.venueAddress}</span> : null}
    </>
  );
}
