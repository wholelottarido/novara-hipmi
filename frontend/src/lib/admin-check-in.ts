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

/**
 * Undo a wrong check-in (OWN-1209-3). `code` may be the QR, the registration number or the invitation code.
 * The server decides who may undo (organizers any time, a scanner only its own check-in for a few minutes).
 */
export function undoCheckIn(code: string, reason: string, csrfToken: string): Promise<ApiResult<CheckInScanView>> {
  return apiRequest<CheckInScanView>("/admin/check-in/undo", { method: "POST", body: { code, reason }, csrfToken });
}

/** Mirrors the server rule so the UI only offers the undo when it can work (the API still decides). */
export function canOfferUndo(role: "ADMIN" | "DEVELOPER" | "SCANNER", me: string, checkIn: { at: string; by: string } | null, windowMinutes: number, now = Date.now()): boolean {
  if (!checkIn) return false;
  if (role !== "SCANNER") return true;
  return checkIn.by === me && now - new Date(checkIn.at).getTime() <= windowMinutes * 60_000;
}
