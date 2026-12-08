import { EXPECTED_VERSION_HEADER, QRIS_MERCHANT_HEADER, STEP_UP_TOKEN_HEADER, type ManualBankView, type ManualQrisView, type PaymentModeChangeRequest, type StepUpResponse, type StepUpScope } from "@hipmi/contracts";
import { apiRequest, type ApiResult } from "./api";

export type PaymentModeName = "MANUAL" | "MIDTRANS";

export interface PaymentSettingsView {
  event: { slug: string; title: string; status: string };
  activeMode: PaymentModeName;
  midtransReady: boolean;
  version: number;
  updatedAt: string;
  updatedBy: string | null;
  pendingByProvider: Record<PaymentModeName, number>;
  changeAvailable: boolean;
  manualBank: ManualBankView | null;
  manualQris: ManualQrisView | null;
}

/** Developer-only (backend returns 403 for ADMIN sessions). */
export function fetchPaymentSettings(signal?: AbortSignal): Promise<ApiResult<PaymentSettingsView>> {
  return apiRequest<PaymentSettingsView>("/admin/settings/payment", signal ? { signal } : {});
}

/** Step-up: re-enter the developer password; returns a short-lived single-use grant (kept in memory only). */
export function requestPaymentStepUp(password: string, csrfToken: string, scope: StepUpScope = "payment-mode:change"): Promise<ApiResult<StepUpResponse["data"]>> {
  return apiRequest<StepUpResponse["data"]>("/admin/settings/payment/reauth", { method: "POST", body: { password, scope }, csrfToken });
}

/** Official manual-transfer account; needs a `payment-bank:change` grant. */
export function updateManualBank(
  body: ManualBankView & { expectedVersion: number },
  csrfToken: string,
  grantToken: string
): Promise<ApiResult<{ version: number; bank: ManualBankView }>> {
  return apiRequest("/admin/settings/payment/bank", { method: "PUT", body, csrfToken, headers: { [STEP_UP_TOKEN_HEADER]: grantToken } });
}

export function changePaymentMode(
  body: PaymentModeChangeRequest,
  csrfToken: string,
  grantToken: string
): Promise<ApiResult<{ activeMode: PaymentModeName; previousMode: PaymentModeName; version: number }>> {
  return apiRequest("/admin/settings/payment", { method: "PATCH", body, csrfToken, headers: { [STEP_UP_TOKEN_HEADER]: grantToken } });
}

/** Uploads/replaces the organizer's static QRIS image; needs a `payment-bank:change` grant. */
export function uploadQris(
  file: File,
  merchantName: string,
  expectedVersion: number,
  csrfToken: string,
  grantToken: string
): Promise<ApiResult<{ version: number; qris: ManualQrisView | null }>> {
  return apiRequest("/admin/settings/payment/qris", {
    method: "PUT",
    rawBody: file,
    csrfToken,
    headers: { [STEP_UP_TOKEN_HEADER]: grantToken, [EXPECTED_VERSION_HEADER]: String(expectedVersion), [QRIS_MERCHANT_HEADER]: encodeURIComponent(merchantName) }
  });
}

export function removeQris(expectedVersion: number, csrfToken: string, grantToken: string): Promise<ApiResult<{ version: number; qris: null }>> {
  return apiRequest("/admin/settings/payment/qris", {
    method: "DELETE",
    csrfToken,
    headers: { [STEP_UP_TOKEN_HEADER]: grantToken, [EXPECTED_VERSION_HEADER]: String(expectedVersion) }
  });
}

/** Developer preview of the stored QRIS (session-authorized, never cached). */
export const qrisPreviewUrl = (updatedAt: string) => `/api/v1/admin/settings/payment/qris?v=${encodeURIComponent(updatedAt)}`;
