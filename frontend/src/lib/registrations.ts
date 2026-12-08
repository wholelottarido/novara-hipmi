import { PROOF_FILENAME_HEADER, type FollowAccountKey, type RegistrationCreateRequest, type RegistrationCreatedView, type RegistrationLookupRequest, type RegistrationStatusView, type RegistrationTicketView } from "@hipmi/contracts";
import { apiRequest, type ApiResult } from "./api";

/** Creates (or, on a double submit with the same idempotency key, returns) a registration. Sets the private cookie. */
export function createRegistration(body: RegistrationCreateRequest): Promise<ApiResult<RegistrationCreatedView>> {
  return apiRequest<RegistrationCreatedView>("/registrations", { method: "POST", body });
}

/** Exchanges the private link token for an HttpOnly cookie on this device. */
export function exchangeAccessToken(token: string): Promise<ApiResult<RegistrationStatusView>> {
  return apiRequest<RegistrationStatusView>("/registrations/access", { method: "POST", body: { token } });
}

export function fetchMyRegistration(signal?: AbortSignal): Promise<ApiResult<RegistrationStatusView>> {
  return apiRequest<RegistrationStatusView>("/registrations/me", signal ? { signal } : {});
}

export function forgetRegistration(): Promise<ApiResult<undefined>> {
  return apiRequest<undefined>("/registrations/me", { method: "DELETE" });
}

/** Private link format: the token rides in the URL fragment, which browsers never send to servers or logs. */
export const ACCESS_FRAGMENT = "akses";
export const privateLink = (origin: string, token: string) => `${origin}/tiket#${ACCESS_FRAGMENT}=${token}`;

/** Uploads a transfer proof for the registration in the participant cookie. The server re-checks type and size. */
export function uploadPaymentProof(file: File): Promise<ApiResult<RegistrationStatusView>> {
  return apiRequest<RegistrationStatusView>("/registrations/me/payment-proof", {
    method: "POST",
    rawBody: file,
    headers: { [PROOF_FILENAME_HEADER]: encodeURIComponent(file.name) }
  });
}

/** Uploads the Instagram follow screenshot for one required account (replaces the previous one). */
export function uploadFollowProof(account: FollowAccountKey, file: File): Promise<ApiResult<RegistrationStatusView>> {
  return apiRequest<RegistrationStatusView>(`/registrations/me/follow-proof/${account}`, { method: "POST", rawBody: file });
}

/** "Tiket saya": registration number + registrant email → private cookie on this device. */
export function lookupRegistration(body: RegistrationLookupRequest): Promise<ApiResult<RegistrationStatusView>> {
  return apiRequest<RegistrationStatusView>("/registrations/lookup", { method: "POST", body });
}

/** QR ticket (only after the payment is verified). */
export function fetchMyTicket(signal?: AbortSignal): Promise<ApiResult<RegistrationTicketView>> {
  return apiRequest<RegistrationTicketView>("/registrations/me/ticket", signal ? { signal } : {});
}
