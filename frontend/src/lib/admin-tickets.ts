import type { TicketFilter, TicketListView } from "@hipmi/contracts";
import { apiRequest, type ApiResult } from "./api";

export function fetchTickets(query: { q: string; status: TicketFilter; offset?: number; limit?: number }, signal?: AbortSignal): Promise<ApiResult<TicketListView>> {
  const params = new URLSearchParams({ status: query.status, offset: String(query.offset ?? 0), limit: String(query.limit ?? 25) });
  if (query.q.trim()) params.set("q", query.q.trim());
  return apiRequest<TicketListView>(`/admin/tickets?${params.toString()}`, signal ? { signal } : {});
}

/** 202 = queued, 200 = a ticket email is still waiting (no duplicate). */
export function resendTicketEmail(registrationId: string, csrfToken: string): Promise<ApiResult<{ queued: boolean }>> {
  return apiRequest<{ queued: boolean }>(`/admin/tickets/${encodeURIComponent(registrationId)}/resend`, { method: "POST", body: {}, csrfToken });
}

/** New QR; the old one stops working immediately and a fresh ticket email is queued. */
export function reissueTicket(registrationId: string, reason: string, csrfToken: string): Promise<ApiResult<{ publicRef: string }>> {
  return apiRequest<{ publicRef: string }>(`/admin/tickets/${encodeURIComponent(registrationId)}/reissue`, { method: "POST", body: { reason }, csrfToken });
}
