# Implementation Plan — HIPMI Padel × Novara

**Status:** Approved on 2026-12-06 (Asia/Jakarta)  
**Architecture:** npm-workspace monorepo, Next.js frontend, Express.js backend, PostgreSQL 18  
**Execution rule:** Complete tasks in dependency order and update `IMPLEMENTATION_STATUS.md` plus `HANDOFF.md` after every meaningful subtask.

## Sources of truth

Latest explicit owner instruction takes priority, followed by `AGENTS.md`/`CLAUDE.md`, `PROJECT_SPEC.md`, `DESIGN.md`, this plan, source code and migrations, `IMPLEMENTATION_STATUS.md`, then `HANDOFF.md`.

## Phase task matrix

| ID | Task | Depends on | Acceptance criteria | Status |
|---|---|---|---|---|
| F01-T01 | Initialize Git and npm workspaces | — | Git exists on `main`; root scripts address frontend/backend/contracts | DONE |
| F01-T02 | Create cross-agent documentation | F01-T01 | Plan, status, handoff, Claude and operational docs exist with no secrets | DONE |
| F01-T03 | Align source specifications | F01-T02 | No active instruction says Next.js owns backend business logic or progress docs live in `docs/` | DONE |
| F01-T04 | Create frontend/backend foundation | F01-T01 | Both workspaces lint, typecheck, test and build | DONE |
| F01-T05 | Move and validate visual assets | F01-T01 | Asset manifest and all 69 included assets exist in `frontend/public/assets` | DONE |
| F02-T01 | Start native Laragon PostgreSQL 18 | F01-T04 | Loopback port 5433 healthcheck passes; dev/test DBs separated | DONE |
| F02-T02 | Define Prisma schema and constraints | F01-T04 | Schema covers all approved domains and `prisma validate` passes | DONE |
| F02-T03 | Create initial migration and fake seed | F02-T02 | Migration applies on disposable DB; seed contains no real participant/secret | DONE |
| F03-T01 | Backend middleware and typed errors | F01-T04 | Request IDs, redacted logs, security headers, validation and error envelope tested | DONE |
| F03-T02 | Admin sessions and password auth | F02-T03,F03-T01 | Login/logout/expiry/CSRF tests pass | DONE |
| F03-T03 | RBAC and audit foundation | F03-T02 | Anonymous and wrong-role direct API calls are rejected and audited where required | DONE |
| F04-T01 | Design tokens and responsive shells | F01-T04 | Option B public/admin shells work at five target widths | IN_PROGRESS |
| F04-T02 | Shared motion and state primitives | F04-T01 | Entrance, reveal, control feedback and reduced motion are demonstrable | IN_PROGRESS |
| F04-T03 | Accessible UI primitives | F04-T01 | Controls expose keyboard, focus, loading, error, success and disabled states | DONE |
| F05-T01 | Published event API and landing | F02-T03,F04-T03 | Landing renders server-backed published data without invented facts | NOT_STARTED |
| F05-T02 | Tournament and Fun Match forms | F05-T01 | Category-specific validation and review work without participant accounts | NOT_STARTED |
| F05-T03 | Atomic registration reservation | F05-T02 | Server snapshots price/provider and concurrent final slot has one winner | NOT_STARTED |
| F05-T04 | Private participant access | F05-T03 | Token exchange creates scoped HttpOnly session and cleans URL | NOT_STARTED |
| F06-T01 | Manual payment instructions | F05-T04 | Instructions use configured official details and block missing configuration | NOT_STARTED |
| F06-T02 | Private proof upload/versioning | F06-T01 | PNG/JPEG/PDF magic bytes and size validated; unauthorized access denied | NOT_STARTED |
| F06-T03 | Admin payment queue | F06-T02,F03-T03 | Authorized admin can inspect history and evidence safely | NOT_STARTED |
| F06-T04 | Reject, resubmit and approve | F06-T03 | Rejection reason required; duplicate/racing decisions are safe | NOT_STARTED |
| F07-T01 | Idempotent payment confirmation | F06-T04 | One confirmation creates at most one ticket and logical email | NOT_STARTED |
| F07-T02 | QR ticket and private download | F07-T01 | Opaque QR is scannable and unavailable before paid | NOT_STARTED |
| F07-T03 | Durable email outbox | F07-T01 | Failure does not roll back payment; retry and resend are idempotent/audited | NOT_STARTED |
| F08-T01 | Admin dashboard and metrics | F05-T03,F06-T04 | Metrics come from DB and distinguish team/person/revenue states | NOT_STARTED |
| F08-T02 | Participant/payment/ticket management | F08-T01 | Filter, search, pagination, details and state handling work | NOT_STARTED |
| F08-T03 | Event/category settings | F03-T03,F08-T01 | Authorized configuration changes validate and audit provisional fields | NOT_STARTED |
| F09-T01 | Mobile QR scanner/check-in | F07-T02,F03-T03 | Invalid/unpaid/revoked/duplicate/concurrent scans handled correctly | NOT_STARTED |
| F09-T02 | Guest list and verified check-in | F09-T01 | Guest identity workflow creates one attendance record | NOT_STARTED |
| F09-T03 | Benefit redemption | F09-T01 | Attendance and benefit remain separate; duplicate redemption prevented | NOT_STARTED |
| F09-T04 | Reports and CSV | F09-T03 | Authorized export is UTF-8 and formula-injection safe | NOT_STARTED |
| F10-T01 | Developer credential and step-up grant | F03-T03 | Wrong/expired/replayed/rate-limited re-auth is rejected | DONE |
| F10-T02 | Payment mode settings | F10-T01 | Atomic versioned change applies to new registrations only and writes audit | NOT_STARTED |
| F10-T03 | Midtrans adapter and checkout | F10-T02 | Readiness guard blocks unready activation; browser callback cannot mark paid | NOT_STARTED |
| F10-T04 | Midtrans webhook reconciliation | F10-T03 | Invalid, mismatched, duplicate and out-of-order fixtures pass | NOT_STARTED |
| F11-T01 | Full automated regression suite | F10-T04 | Required unit, integration and E2E scenarios recorded with actual outcomes | NOT_STARTED |
| F11-T02 | Responsive, accessibility and visual QA | F04-T02,F11-T01 | Five viewport screenshots, keyboard and reduced-motion checks recorded | NOT_STARTED |
| F11-T03 | Security and performance pass | F11-T01 | High findings fixed; LCP/CLS profile and limitations recorded | NOT_STARTED |
| F12-T00 | Frontend client-review preview on EasyPanel | F04-T03 | `NEXT_PUBLIC_PREVIEW_MODE` works without backend; Railpack commands verified by clean-copy build/start; guide ready | IN_PROGRESS |
| F12-T01 | EasyPanel Railpack service configs (no Docker) | F11-T03 | Frontend and backend services build from repo root with workspace-scoped installs; no Dockerfile/registry/Actions | NOT_STARTED |
| F12-T02 | EasyPanel deployment guide | F12-T01 | Same-origin routing, internal DB, upload volume and controlled migration documented | NOT_STARTED |
| F12-T03 | Final handover and launch checklist | F12-T02 | Documentation matches source and all external launch gates are explicit | NOT_STARTED |

## Locked implementation decisions

- Frontend never imports Prisma or server secrets; backend owns all business logic.
- API prefix is `/api/v1` with `{ data, meta? }` success and `{ error: { code, message, requestId, fieldErrors? } }` failure envelopes.
- Manual Payment is the initial mode. Provider is snapshotted on registration/payment attempt.
- Participant access uses a high-entropy token exchange into a scoped HttpOnly session.
- Quota is reserved transactionally per team for Tournament and per person for Fun Match.
- PostgreSQL uses UUID keys, UTC `timestamptz`, integer IDR and SQL migrations for partial indexes/check constraints.
- Payment, registration, ticket, attendance and email statuses remain separate state machines.
- Ticket/payment confirmation is transactional and idempotent; provider/network email calls do not run inside the transaction.
- One QR represents a Tournament team until split-arrival rules are approved.
- Production builds are prepared locally/CI only; this plan does not authorize deployment or VPS changes.

## Definition of done

A task is `DONE` only when implementation exists, acceptance criteria are satisfied, relevant commands and actual outcomes are recorded, public contracts/documentation are updated, and `HANDOFF.md` identifies the next specific task. Missing external facts remain explicit launch gates rather than fabricated configuration.
