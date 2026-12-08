import type { PaymentApproveRequest, PaymentQueueView, PaymentRejectRequest } from "@hipmi/contracts";
import { apiRequest, type ApiResult } from "./api";

export type PaymentQueueFilter = "PENDING_VERIFICATION" | "PAID" | "REJECTED" | "all";

export function fetchPaymentQueue(query: { status: PaymentQueueFilter; q: string; offset?: number }, signal?: AbortSignal): Promise<ApiResult<PaymentQueueView>> {
  const params = new URLSearchParams({ status: query.status, offset: String(query.offset ?? 0), limit: "50" });
  if (query.q.trim()) params.set("q", query.q.trim());
  return apiRequest<PaymentQueueView>(`/admin/payments?${params.toString()}`, signal ? { signal } : {});
}

export function approvePayment(attemptId: string, body: PaymentApproveRequest, csrfToken: string): Promise<ApiResult<{ publicRef: string }>> {
  return apiRequest(`/admin/payments/${encodeURIComponent(attemptId)}/approve`, { method: "POST", body, csrfToken });
}

export function rejectPayment(attemptId: string, body: PaymentRejectRequest, csrfToken: string): Promise<ApiResult<{ publicRef: string; holdUntil: string }>> {
  return apiRequest(`/admin/payments/${encodeURIComponent(attemptId)}/reject`, { method: "POST", body, csrfToken });
}

/** Same-origin URL of a private proof; the admin session cookie authorizes it (never cached). */
export const proofUrl = (proofId: string) => `/api/v1/admin/payments/proofs/${encodeURIComponent(proofId)}/file`;
export const followProofUrl = (id: string) => `/api/v1/admin/payments/follow-proofs/${encodeURIComponent(id)}/file`;

/** Undo a mistaken approval (payment → rejected, registration → pending again). */
export function revokePayment(attemptId: string, reason: string, csrfToken: string): Promise<ApiResult<{ publicRef: string; holdUntil: string }>> {
  return apiRequest(`/admin/payments/${encodeURIComponent(attemptId)}/revoke`, { method: "POST", body: { reason }, csrfToken });
}
