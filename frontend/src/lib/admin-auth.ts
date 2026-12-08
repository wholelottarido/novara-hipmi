import type { AdminLoginRequest, AdminRole } from "@hipmi/contracts";
import { apiRequest, type ApiResult } from "./api";

export interface AdminSession {
  admin: { id: string; email: string; role: AdminRole };
  csrfToken: string;
  expiresAt: string;
}

export function loginAdmin(input: AdminLoginRequest): Promise<ApiResult<AdminSession>> {
  return apiRequest<AdminSession>("/admin/auth/login", { method: "POST", body: input });
}

export function fetchAdminSession(signal?: AbortSignal): Promise<ApiResult<AdminSession>> {
  return apiRequest<AdminSession>("/admin/auth/session", signal ? { signal } : {});
}

export function logoutAdmin(csrfToken: string): Promise<ApiResult<undefined>> {
  return apiRequest<undefined>("/admin/auth/logout", { method: "POST", csrfToken });
}

/** Maps API failures to participant-safe Indonesian copy for the login form. */
export function loginErrorMessage(result: Extract<ApiResult<unknown>, { ok: false }>): string {
  switch (result.code) {
    case "INVALID_CREDENTIALS":
      return "Email atau password salah. Periksa lagi lalu coba ulang.";
    case "RATE_LIMITED": {
      const minutes = result.retryAfterSeconds ? Math.max(1, Math.ceil(result.retryAfterSeconds / 60)) : null;
      return minutes
        ? `Terlalu banyak percobaan. Coba lagi dalam ${minutes} menit.`
        : "Terlalu banyak percobaan. Coba lagi nanti.";
    }
    case "NOT_FOUND":
      return "Layanan login belum aktif di server ini. Hubungi pengembang.";
    case "ORIGIN_REJECTED":
      return "Permintaan ditolak karena asal halaman tidak dikenali. Muat ulang halaman.";
    default:
      return result.message;
  }
}
