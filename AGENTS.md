# AGENTS.md — HIPMI Padel × Novara

## 1. Mission and source of truth

Act as a fullstack engineer and UI/motion engineer building the HIPMI PT UNJ padel event registration MVP. Deliver working, tested code, not only a plan or a static mockup. Use Indonesian for participant/admin copy and communication; English identifiers and sports headlines are acceptable.

- `PROJECT_SPEC.md` is the detailed product and technical specification. Read it before initial implementation; consult the relevant sections before each change.
- `IMPLEMENTATION_PLAN.md` is the approved execution baseline. `IMPLEMENTATION_STATUS.md` is the durable progress ledger and `HANDOFF.md` is the latest cross-agent snapshot. Read all three when resuming work.
- Refer to `docs/references/hipmi-padel-demo.html`, `hipmi-padel-preview.png` and `UML_Activity_Diagram_HIPMI_Novara.pdf` (also check the repository root). The HTML is a visual prototype, not production code. If references are missing, record the limitation and use the design spec.
- Latest explicit project-owner instructions take precedence over older product assumptions. Record approved scope changes; do not silently change business rules.

## 2. Working rules

1. Inspect the repository, existing changes, package scripts and relevant requirements before editing. Preserve unrelated user changes and existing working behavior.
2. For substantial tasks, define a small implementation plan, then implement and test in the same task. Deliver incremental working features; do not stop at planning unless asked.
3. Use a maintainable modular monolith; avoid speculative abstractions, microservices, unnecessary packages or unrelated refactors.
4. Verify library APIs against the installed version and official documentation when needed. Do not invent integrations, API responses or test results.
5. Make reasonable reversible engineering decisions, document assumptions and continue independent tasks when blocked. Ask before destructive changes, purchases, production actions or consequential business decisions.
6. Update implementation status at meaningful checkpoints. Final reports should state changed files, commands/tests and actual outcomes, blockers and the next actionable step.

## 3. Stack and environment boundaries

- npm-workspace monorepo with `frontend/` (Next.js App Router presentation layer), `backend/` (Express.js modular monolith and all business logic), and `packages/contracts/` (shared DTO/Zod contracts). TypeScript strict, Node.js 24 LTS, npm lockfile, Tailwind CSS, shadcn/ui, Lucide, Motion for React (`motion/react`).
- PostgreSQL 18, Prisma v7 with PostgreSQL adapter and `pg`, versioned migrations; Zod and React Hook Form. Auth.js or equivalent server-side sessions. QR generation/scanning, email outbox and payment adapters as specified.
- Local development only: Next.js `http://localhost:3001`; Express.js `http://localhost:4000`; PostgreSQL 18 native via Laragon at `127.0.0.1:5433`, database `hipmi_padel_dev`, user `hipmi_dev`. Follow `docs/LOCAL_DATABASE.md`; do not use Docker for the local database. Port 3000 on Windows is reserved for the EasyPanel tunnel.
- Never point local development, seeds, migration experiments or automated tests at production. Check database target before schema or data changes. Prefer a separate disposable test database.
- Existing production infrastructure: Jagoan Hosting Nebula (2 core, 2 GB RAM, nominal 40 GB disk), Ubuntu 24.04, EasyPanel project `hipmi-padel`, service `postgres` (PostgreSQL 18), database `novara_hipmi`, internal host `hipmi-padel_postgres:5432`. Exposed port remains 0. Domain deferred.
- Do not purchase or provision Vercel, Supabase, another VPS or another managed DB. Do not modify, access or deploy to the existing VPS unless separately authorized. Prepare deployment documentation locally. Deployment uses the EasyPanel built-in builder (Railpack) from the GitHub repository root; do not add Dockerfile, Docker Compose, GitHub Container Registry images or GitHub Actions image builds (owner decision 2026-12-06). See `DEPLOYMENT_GUIDE.md`. Keep VPS builds lean: install only the workspaces a service needs and never run backend builds, migrations or seeds for the frontend preview.
- Existing storage mount and local SQL connection have been checked; production credential rotation, firewall, swap, remote backup success/restore and capacity remain launch gates. Do not claim they passed without evidence.

- Client Review Mode: `NEXT_PUBLIC_PREVIEW_MODE=true` (build-time) serves public pages without backend, disables admin and every API request, shows a Preview badge and noindex/nofollow. Normal mode must keep working when it is unset.

### Database tunnel — local Windows development

Status: AKTIF sejak 2026-12-06 (setup owner DB_TUNNEL_SETUP.md §1–3 selesai; helper terverifikasi `started` → `existing` + Prisma). Agent menjalankan helper lewat tool PowerShell. Dari Git Bash, execution policy `RemoteSigned` sistem memblokir script ini: jangan memakai `-ExecutionPolicy Bypass` atau mengubah policy; laporkan ke owner. Bila ssh-agent belum memuat key (setelah reboot), helper gagal dengan `SSH exited (255)`: minta owner menjalankan `Start-Service ssh-agent` + `ssh-add` key `novara_db_tunnel`; jangan membuka tunnel dengan akun lain.

1. Sebelum setiap tugas yang bergantung pada database, baca AGENT_ACCESS.md dan DB_TUNNEL_SETUP.md lalu jalankan dari root repo: `powershell -NoProfile -File .\scripts\ensure-db-tunnel.ps1`. Owner mengizinkan helper ini dijalankan tanpa persetujuan berulang.
2. Hasil yang diharapkan `TUNNEL_LISTENING ... (started|existing)`. Port terbuka bukan bukti koneksi DB: verifikasi target `127.0.0.1:15432 / novara_hipmi_dev` lewat `npx --no-install prisma migrate status` (dari `backend/`) atau query read-only (`SELECT current_database(), current_user`).
3. Bila koneksi terputus saat bekerja, jalankan helper sekali lagi dan uji ulang konektivitas. Jangan mengulang mutasi/transaksi yang hasilnya belum diketahui; periksa dulu state DB secara read-only.
4. Bila helper gagal (auth, host key, IP gateway berubah, port dipakai listener lain) atau DB tetap tidak terjangkau: berhenti dan laporkan. Jangan mematikan proses lain.
5. Jangan mengubah SSH config, host key, firewall, Docker, ACL production, credential, execution policy, atau izin agent secara otomatis. Jangan memakai root, jangan mengakses production, jangan menampilkan secret. Hak migration/data tetap mengikuti AGENT_ACCESS.md beserta keputusan owner yang tercatat.

## 4. Product invariants

- Two event categories: tournament (per team, team name, member names, representative email, delegation) and fun match (per person, name, email, delegation). HIPMI PT and external delegates supported.
- One QR per tournament team, one per fun match participant. No public participant account required. Private status/ticket access via high-entropy token, not a guessable ID or email alone.
- Prices, quota, dates, number of team members, benefit, venue, bank details and H-3 technical meeting deadline remain configurable and provisional until organizer confirmation. Demo values must be labeled. Keep real registration closed until publication requirements are met.
- Server is authoritative for amount (integer IDR), category, mode, quota and status. Use transactional reservation/expiry, concurrency-safe updates and idempotency. Paid registration data cannot be silently edited.
- Admin functions: participants, payments, ticket status/resend, scanner, guest list, attendance/benefit and CSV report. Guest-list check-in requires identity verification; missing QR alone is not an exemption. Prevent repeat check-in and duplicate benefits. Team split-arrival rules require organizer confirmation.
- No bracket, live scores, native app, or full multi-event feature in MVP unless requested.

## 5. Payment — mandatory priorities and access control

### Manual first

`MANUAL` is the default active mode while Midtrans merchant verification is pending. Complete the manual flow independently: registration → official payment instructions → private proof upload → admin reconciliation with bank records → approve/reject → ticket and email. Rejection requires reason; allow resubmission within policy. Protect proofs, validate MIME/magic bytes and size, and keep audit history. An uploaded file alone must never mark a payment as paid.

### Midtrans adapter

Prepare `MIDTRANS` in the same application behind a server-side provider interface and readiness guard. No real transaction or merchant account changes during development. Use test doubles explicitly isolated from production; use authorized sandbox only if available. Verify webhook authenticity, order, amount and actual provider status; never trust browser success callbacks. Handle pending, failed, expired, duplicate/out-of-order and reconciliation cases. Both providers call one transactional payment-confirmation path for ticket and outbox creation.

### Developer-only switch

- Route: `/admin/settings/payment` (Admin → Settings → Payment Method). Normal HIPMI admins cannot view or mutate this setting, even through direct API calls. Only authenticated `DEVELOPER` accounts with scoped server-side re-authentication can change it.
- Require the separately supplied developer password through `DEVELOPER_SETTINGS_PASSWORD` in a private local environment; provision a salted strong hash, never commit or expose plaintext. Do not use the temporary password for production. No role bypass or shared public developer login. Re-auth must expire, be rate-limited, and be consumed on save; audit actor, reason, old/new mode and timestamp.
- Store current mode in the database; env is initial bootstrap only. No public toggle, client-side source of truth, or redeployment required for a valid switch. Show merchant readiness, current mode, pending count and change confirmation; block activation when Midtrans is unready.
- Mode changes affect only new registrations. Preserve the original mode and price snapshot for existing registrations/attempts; continue processing outstanding manual reviews and authentic Midtrans notifications regardless of current mode. No silent conversion of pending or paid transactions.

## 6. UI and motion quality (required)

Use Option B — Urban Professional / sport & padel. Primary `#233BC5`, accent `#D0F544`, off-white `#F5F6F2`, ink `#101828`; Archivo Black (display) and DM Sans (body) or compatible licensed fonts. Use oversized sporty typography, strong court/racket imagery, bold geometric composition, editorial spacing and a clean functional admin panel. Preserve the selected prototype direction; avoid generic SaaS aesthetics.

Motion is a deliverable, not an optional polish pass:
- Staggered hero entrance, scroll reveals for sections/cards, restrained parallax, route/page entrance transitions.
- Hover/tap/focus feedback on buttons, animated category selection and registration step transitions.
- Loading skeletons, inline validation, accessible dialogs, status feedback, ticket reveal and scan success/error feedback.
- Use shared motion primitives and transform/opacity where practical; avoid scroll hijacking, animation-induced layout shifts, excessive delays or heavy animation dependencies. Honor `prefers-reduced-motion`; never hide essential content or block interaction behind animation.
- Verify layouts on 360/390px mobile, tablet and desktop; check keyboard focus, contrast, readable text and usable touch targets. Capture actual screenshots when browser tooling is available. Do not claim visual parity without comparing the reference.

## 7. Engineering and security guardrails

- Keep business logic in server-side services; use shared schemas and typed contracts. Keep client components focused on interactive UI. No server-only modules or secrets in client bundles.
- Validate all inputs on the server; enforce role/ownership on every protected endpoint. Use parameterized queries, secure sessions, CSRF/origin protection, no-store for private pages, rate limiting and audit records.
- Never expose PostgreSQL publicly. Production uses a least-privilege runtime DB role separate from provisioning/migration roles. Never run `prisma migrate reset`, destructive seeds or unapproved migrations against production.
- Keep `.env`, `.env.*` (except `.env.example`), proof uploads, backups, access tokens and credentials out of Git/logs/screenshots. `.env.example` contains placeholders only. Do not read or print secret values unnecessarily.
- Store uploads on private persistent storage with authorization; DB backup alone does not include files. QR payload must not directly contain personal details. Use transactional unique constraints for ticket, check-in and benefit issuance.
- Use durable email outbox/retry; local email sink only, no real mail to participants in tests. Payment confirmation must not be undone by a mail failure. Protect CSV exports against formula injection and unauthorized access.
- Authorized organizer handles real payment accounts, merchant verification, refunds and privacy decisions. Never bypass verification or activate live payment without approval.

## 8. Development order

1. Foundation: inspect/init project, native Laragon PostgreSQL, env example, Prisma schema/migrations/seed, authentication and RBAC.
2. Visual foundation: Option B landing, responsive layout, reusable motion and UI components.
3. Registration: category forms, review, DB persistence, price and quota validation, secure status access.
4. Manual payment: upload, admin review, approve/reject, reupload and audit.
5. Ticketing: unique QR, email outbox, status/retry/resend.
6. Admin and attendance: dashboard, participants, guest list, scan, benefit, reports.
7. Developer settings and Midtrans adapter: readiness, re-auth, audit, mode snapshots and test webhook cases.
8. QA and handover: automated tests, responsive review, EasyPanel Railpack service configuration (no Dockerfiles), README, deployment checklist and cross-agent checkpoint.

Build developer role/settings schema early. Phases 1–6 cannot be blocked by merchant verification or domain selection.

## 9. Testing and definition of done

Maintain reproducible scripts in `package.json` and document them in README. Use Vitest/integration tests and Playwright where appropriate. Inspect actual scripts before running; implement missing scripts rather than reporting them as passed.

Minimum checks before declaring a feature complete:
- `npm run lint`, `npm run typecheck`, relevant unit/integration/e2e tests and `npm run build` (or equivalent documented commands). Record exit outcomes; if a check is unavailable, explicitly mark it untested.
- Registration for both categories, price tampering, validation, last-slot concurrency and duplicate submission.
- Manual reject/reupload/approve, upload authorization and duplicate approval; no ticket before verified payment.
- Valid QR, unpaid/invalid QR rejection, concurrent double scan, guest check-in and duplicate benefit prevention.
- Ordinary admin denied developer settings via UI and API; developer wrong-password, rate limit, re-auth expiration/replay, audit and readiness checks. Mode switch preserves existing transactions.
- Midtrans invalid signature/amount, duplicate/out-of-order/pending/expired events with local test fixtures; no real transactions. Email failure/retry and private export access.
- Motion/keyboard/reduced-motion behavior; mobile/desktop visual check. No fake success states, broken CTAs or empty critical paths.

A feature is done only when code exists, relevant tests are run or limitations explicitly recorded, and documentation reflects actual behavior. Production launch requires separate approval and the security/operational gates in `PROJECT_SPEC.md`.

## 10. Documentation and handoff

Maintain `README.md`, `IMPLEMENTATION_PLAN.md`, `IMPLEMENTATION_STATUS.md`, `HANDOFF.md`, `API_DOCUMENTATION.md`, `TESTING_REPORT.md`, and `DEPLOYMENT_GUIDE.md` at repository root. `docs/` is reserved for the UML. Update status and handoff after every meaningful subtask, schema/API change, or test checkpoint. Use only `NOT_STARTED`, `IN_PROGRESS`, `DONE`, or `BLOCKED`; record actual commands and outcomes. Keep `PROJECT_SPEC.md` as product spec, not a place for secrets or fabricated status.

## 11. Cross-agent continuity

- Codex and Claude Code must reconstruct state from repository documentation, Git history and source code, never from private conversation history.
- Before work, read the plan/status/handoff, inspect `git status`, recent commits and relevant diffs. Preserve uncommitted work and never reset or clean without approval.
- `IMPLEMENTATION_STATUS.md` is historical and append-oriented. `HANDOFF.md` is the concise current snapshot. Update both after each meaningful subtask, not only at phase boundaries.
- Every task uses the stable IDs declared in `IMPLEMENTATION_PLAN.md`. A task is `DONE` only after its acceptance criteria and relevant tests are satisfied or limitations are explicitly recorded.
- Do not run multiple coding agents concurrently against the same working tree.
