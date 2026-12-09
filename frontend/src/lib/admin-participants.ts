import type { ParticipantDetailView, ParticipantListView, ParticipantStatusFilter } from "@hipmi/contracts";
import { apiRequest, type ApiResult } from "./api";

export type ParticipantCategoryFilter = "all" | "TOURNAMENT" | "FUN_MATCH";

export function fetchParticipants(
  query: { q: string; status: ParticipantStatusFilter; category: ParticipantCategoryFilter; offset?: number; limit?: number },
  signal?: AbortSignal
): Promise<ApiResult<ParticipantListView>> {
  const params = new URLSearchParams({ status: query.status, category: query.category, offset: String(query.offset ?? 0), limit: String(query.limit ?? 25) });
  if (query.q.trim()) params.set("q", query.q.trim());
  return apiRequest<ParticipantListView>(`/admin/participants?${params.toString()}`, signal ? { signal } : {});
}

export function fetchParticipant(id: string, signal?: AbortSignal): Promise<ApiResult<ParticipantDetailView>> {
  return apiRequest<ParticipantDetailView>(`/admin/participants/${encodeURIComponent(id)}`, signal ? { signal } : {});
}

/** 202 = queued, 200 = a ticket email is still waiting (no duplicate). */
export function resendTicket(id: string, csrfToken: string): Promise<ApiResult<{ queued: boolean }>> {
  return apiRequest<{ queued: boolean }>(`/admin/participants/${encodeURIComponent(id)}/resend-ticket`, { method: "POST", body: {}, csrfToken });
}

/** Cancel keeps the record for reports; `refundToHandle` = it was already paid (refund is manual). */
export function cancelParticipant(id: string, reason: string, csrfToken: string): Promise<ApiResult<{ publicRef: string; refundToHandle: boolean }>> {
  return apiRequest<{ publicRef: string; refundToHandle: boolean }>(`/admin/participants/${encodeURIComponent(id)}/cancel`, { method: "POST", body: { reason }, csrfToken });
}

/** Permanent removal; the server refuses registrations that ever paid, got a ticket or a benefit. */
export function deleteParticipant(id: string, reason: string, csrfToken: string): Promise<ApiResult<{ publicRef: string }>> {
  return apiRequest<{ publicRef: string }>(`/admin/participants/${encodeURIComponent(id)}/delete`, { method: "POST", body: { reason }, csrfToken });
}
