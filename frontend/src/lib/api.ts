import { apiErrorSchema } from "@hipmi/contracts";
import { PREVIEW_DISABLED_MESSAGE, PREVIEW_MODE } from "./preview";

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
      fieldErrors?: Record<string, string[]>;
      retryAfterSeconds?: number;
      /** Some conflicts carry context next to the error (e.g. who checked in first). */
      details?: unknown;
    };

const NETWORK_ERROR = {
  ok: false as const,
  status: 0,
  code: "NETWORK_ERROR",
  message: "Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi."
};

/**
 * Same-origin fetch to the Express API through the Next.js `/api` rewrite.
 * Cookies are HttpOnly and sent automatically; tokens never touch storage.
 */
export async function apiRequest<T>(
  path: string,
  init: {
    method?: string;
    body?: unknown;
    /** Raw file upload: sent as-is with its own Content-Type (no JSON encoding). */
    rawBody?: Blob;
    csrfToken?: string;
    headers?: Record<string, string>;
    signal?: AbortSignal;
  } = {},
  options: { preview?: boolean } = {}
): Promise<ApiResult<T>> {
  // Client Review Mode: never contact the backend (no data, credentials or payments leave the browser).
  if (options.preview ?? PREVIEW_MODE) {
    return { ok: false, status: 503, code: "PREVIEW_MODE", message: PREVIEW_DISABLED_MESSAGE };
  }

  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method: init.method ?? "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(init.rawBody ? { "Content-Type": init.rawBody.type || "application/octet-stream" } : {}),
        ...(init.csrfToken ? { "x-csrf-token": init.csrfToken } : {}),
        ...init.headers
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      ...(init.rawBody ? { body: init.rawBody } : {}),
      ...(init.signal ? { signal: init.signal } : {})
    });
  } catch {
    return NETWORK_ERROR;
  }

  if (response.status === 204) return { ok: true, status: 204, data: undefined as T };

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (response.ok && payload && typeof payload === "object" && "data" in payload) {
    return { ok: true, status: response.status, data: (payload as { data: T }).data };
  }

  const parsed = apiErrorSchema.safeParse(payload);
  const retryAfter = Number(response.headers.get("retry-after"));
  const base = {
    ok: false as const,
    status: response.status,
    ...(payload && typeof payload === "object" && "data" in payload ? { details: payload.data } : {}),
    ...(Number.isFinite(retryAfter) && retryAfter > 0 ? { retryAfterSeconds: retryAfter } : {})
  };

  if (parsed.success) {
    return {
      ...base,
      code: parsed.data.error.code,
      message: parsed.data.error.message,
      ...(parsed.data.error.fieldErrors ? { fieldErrors: parsed.data.error.fieldErrors } : {})
    };
  }

  // Non-envelope failures: backend unreachable behind the proxy (5xx) or unknown shape.
  return response.status >= 500
    ? { ...base, code: "SERVICE_UNAVAILABLE", message: "Layanan sedang tidak tersedia. Coba beberapa saat lagi." }
    : { ...base, code: "UNEXPECTED_RESPONSE", message: "Terjadi kesalahan tak terduga. Coba lagi." };
}
