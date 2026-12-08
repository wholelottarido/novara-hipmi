import type { PublicEventView, RegistrationState } from "@hipmi/contracts";
import { PREVIEW_MODE } from "./preview";

const UNPUBLISHED: PublicEventView = { published: false };

/**
 * Server-side read of the published event for the landing cards.
 * - Client Review Mode never contacts the backend.
 * - Any failure (backend down, timeout, bad payload) falls back to "unpublished": the cards show TBA,
 *   never stale or invented numbers.
 * - Not cached: when an admin closes a category or the last slot fills, the very next visitor must see it
 *   (a time-based cache served one stale view after expiry). One light query per landing visit.
 */
export async function loadPublicEvent(): Promise<PublicEventView> {
  if (PREVIEW_MODE) return UNPUBLISHED;
  const backend = process.env.BACKEND_INTERNAL_URL ?? "http://localhost:4000";
  try {
    const response = await fetch(`${backend}/api/v1/public/event`, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (!response.ok) return UNPUBLISHED;
    const body = (await response.json()) as { data?: PublicEventView };
    return body.data && typeof body.data.published === "boolean" ? body.data : UNPUBLISHED;
  } catch {
    return UNPUBLISHED;
  }
}

export const CATEGORY_SLUG = { TOURNAMENT: "tournament", FUN_MATCH: "fun-match" } as const;

export const REGISTRATION_LABEL: Record<RegistrationState, string> = {
  open: "Pendaftaran dibuka",
  full: "Slot penuh",
  closed: "Pendaftaran ditutup",
  upcoming: "Coming soon"
};
