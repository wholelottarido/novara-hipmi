import type { GuestCheckInRequest, GuestCreateRequest, GuestListView, GuestView } from "@hipmi/contracts";
import { apiRequest, type ApiResult } from "./api";

export type GuestStatusFilter = "all" | "pending" | "checked-in";

export function fetchGuests(
  query: { q: string; status: GuestStatusFilter; offset?: number; limit?: number },
  signal?: AbortSignal
): Promise<ApiResult<GuestListView>> {
  const params = new URLSearchParams({ status: query.status, offset: String(query.offset ?? 0), limit: String(query.limit ?? 50) });
  if (query.q.trim()) params.set("q", query.q.trim());
  return apiRequest<GuestListView>(`/admin/guests?${params.toString()}`, signal ? { signal } : {});
}

export function createGuest(body: GuestCreateRequest, csrfToken: string): Promise<ApiResult<GuestView>> {
  return apiRequest<GuestView>("/admin/guests", { method: "POST", body, csrfToken });
}

/** 409 ALREADY_CHECKED_IN means another device checked this guest in first. */
export function checkInGuest(id: string, body: GuestCheckInRequest, csrfToken: string): Promise<ApiResult<GuestView>> {
  return apiRequest<GuestView>(`/admin/guests/${encodeURIComponent(id)}/check-in`, { method: "POST", body, csrfToken });
}

/** Removes a guest entered by mistake. 409 GUEST_CHECKED_IN when the guest already checked in. */
export function deleteGuest(id: string, csrfToken: string): Promise<ApiResult<{ id: string }>> {
  return apiRequest<{ id: string }>(`/admin/guests/${encodeURIComponent(id)}`, { method: "DELETE", csrfToken });
}

/** (Re)send the QR invitation; a new email address also issues a new QR. 202 = queued, 200 = already waiting. */
export function resendInvitation(id: string, email: string, csrfToken: string): Promise<ApiResult<{ guest: GuestView; queued: boolean }>> {
  return apiRequest(`/admin/guests/${encodeURIComponent(id)}/invite`, { method: "POST", body: email ? { email } : {}, csrfToken });
}
