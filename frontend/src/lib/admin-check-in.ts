import type { CheckInScanView } from "@hipmi/contracts";
import { apiRequest, type ApiResult } from "./api";

/** Look up a scanned/typed code without checking in. */
export function scanCode(code: string, csrfToken: string, signal?: AbortSignal): Promise<ApiResult<CheckInScanView>> {
  return apiRequest<CheckInScanView>("/admin/check-in/scan", { method: "POST", body: { code }, csrfToken, ...(signal ? { signal } : {}) });
}

/**
 * Record attendance. The server resolves the code again; a 409/404 carries the current scan view in
 * `details` (e.g. who checked in first), read it with `scanViewOf`.
 */
export function confirmCheckIn(code: string, identityNote: string, csrfToken: string): Promise<ApiResult<CheckInScanView>> {
  return apiRequest<CheckInScanView>("/admin/check-in/confirm", { method: "POST", body: identityNote ? { code, identityNote } : { code }, csrfToken });
}

export function scanViewOf(details: unknown): CheckInScanView | null {
  return details && typeof details === "object" && "verdict" in details ? (details as CheckInScanView) : null;
}
