# API Documentation

**Base path:** `/api/v1`  
**Status:** Foundation only; entries below distinguish implemented and planned endpoints.

## Response envelope

```json
{ "data": {}, "meta": {} }
```

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Pesan aman untuk pengguna.",
    "requestId": "uuid",
    "fieldErrors": {}
  }
}
```

## Implemented

### `GET /health`

- Access: public.
- Cache: `no-store`.
- Success: `200 { "data": { "status": "ok" } }`.
- Does not expose database, environment, build, or credential details.

### Admin authentication (`/admin/auth`)

Aktif hanya bila backend memiliki `DATABASE_URL` dan `SESSION_SECRET` (wajib di production). Diuji dengan repository in-memory; verifikasi terhadap PostgreSQL nyata masih tertunda (F02-T01 BLOCKED).

| Method & path | Access | Behavior |
|---|---|---|
| `POST /admin/auth/login` | Public, rate limited | Body `{ email, password }` (Zod `adminLoginRequestSchema`). `200 { data: { admin: { id, email, role }, csrfToken, expiresAt } }` + cookie sesi. `401 INVALID_CREDENTIALS` generik untuk akun tidak ada/nonaktif/password salah. `429 RATE_LIMITED` + `Retry-After` setelah 5 kegagalan per email+IP atau 30 per IP dalam 15 menit. |
| `GET /admin/auth/session` | Admin session | `200` bentuk sama dengan login (memulihkan `csrfToken` setelah reload). `401 UNAUTHENTICATED`. |
| `POST /admin/auth/logout` | Admin session + `x-csrf-token` | `204`, sesi dicabut di DB, cookie dihapus. `403 CSRF_INVALID` tanpa token valid. |

- Cookie: `hipmi_admin` (dev) / `__Host-hipmi_admin` (production), `HttpOnly`, `SameSite=Strict`, `Path=/`, `Secure` di production. Token acak 256-bit; DB hanya menyimpan SHA-256 hash.
- Semua respons auth `Cache-Control: no-store`.
- Audit: `ADMIN_LOGIN_SUCCEEDED`, `ADMIN_LOGIN_FAILED`, `ADMIN_LOGIN_RATE_LIMITED`, `ADMIN_LOGOUT`, `AUTHZ_DENIED`. Email dan password tidak dicatat; IP disimpan sebagai HMAC.
- Middleware `requireAdmin(...roles)`: `401 UNAUTHENTICATED`, `403 FORBIDDEN` (role salah, diaudit), `403 CSRF_INVALID` untuk metode unsafe tanpa `x-csrf-token` valid.
- Provisioning akun hanya via CLI lokal `npm run admin:create -w backend` (tidak ada signup admin publik).

## Implemented platform behavior

- Every request handled by the main application receives an `x-request-id`; authorization and cookie headers are redacted from structured logs.
- Unknown routes return `404 NOT_FOUND` in the standard envelope.
- Semua `POST/PUT/PATCH/DELETE` di `/api/v1` dengan header `Origin`/`Referer` selain `FRONTEND_ORIGIN` ditolak `403 ORIGIN_REJECTED`.
- `429` menyertakan header `Retry-After` (detik).
- Zod request validation returns `422 VALIDATION_ERROR` with field-level messages and never echoes submitted values.
- Malformed JSON returns `400 INVALID_JSON`; JSON above the route limit returns `413 PAYLOAD_TOO_LARGE`.
- Unexpected errors are logged server-side and return a generic `500 INTERNAL_ERROR` message.

## Planned contracts

- Public: event, registration, participant access exchange, payment proof, checkout, ticket and Midtrans webhook.
- Admin: dashboard, participants, payments, proofs, tickets, check-in, benefits, guests, reports and event settings.
- Developer: safe payment settings, step-up re-authentication and atomic mode update.

Endpoints move from planned to implemented only when routes, authorization, validation and tests exist. See `IMPLEMENTATION_PLAN.md` for task ownership.
