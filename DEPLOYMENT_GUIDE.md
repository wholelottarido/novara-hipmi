# Deployment Guide

## Current status

Preparation only. This repository does not authorize deployment, production database access, firewall changes, DNS changes, live payments, or VPS modification.

## Target architecture

- EasyPanel project: `hipmi-padel`.
- Frontend and backend deploy as separate services from prebuilt `linux/amd64` images.
- Public origin routes `/api/*` to backend and other paths to frontend.
- Backend connects over the private network to `hipmi-padel_postgres:5432`, database `novara_hipmi`.
- PostgreSQL remains unexposed.
- Proof uploads use a private persistent backend mount and separate backup policy.
- Runtime DB role and controlled migration role are separate.

## Release contract

1. Run lint, typecheck, tests and both production builds locally/CI.
2. Build immutable frontend/backend images off the 2 GB VPS.
3. Back up database and private files; verify restore process on a separate target.
4. Review migration SQL and run `prisma migrate deploy` as an authorized one-off step.
5. Start application services without automatic schema mutation.
6. Verify health, auth, registration, manual payment, ticket, scanner and rollback path.

## Launch gates

- Organizer-approved event date, venue, prices, quotas, team size and benefits.
- Official bank details and reconciliation staff.
- Privacy/consent, cancellation/refund and split-arrival rules.
- Production admin/developer accounts and rotated credentials.
- Domain/HTTPS, email sender, Midtrans merchant readiness and callback URLs.
- Firewall, swap/capacity, backup schedule and restore evidence.
- Mobile check-in fallback for network outage.

Actual EasyPanel values and secrets must live in private deployment settings, never this document.
