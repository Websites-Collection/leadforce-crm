# LeadForce CRM — v0.1 foundation

Independent CRM inspired by Twenty's people, organizations, views, pipelines and workflows. No Twenty runtime or SDK dependency. No Docker, WSL or Redis. Cloudflare Workers hosts the application and API; Neon PostgreSQL is authoritative for CRM records. Supabase remains the authoritative research catalog. External integrations are not enabled by default.

## Scope
Owner dashboard, client workspaces, contacts, organizations, lead pipeline, source-backed retirement signals, tasks, approval queue, campaigns, inbox, bookings, billing and agent execution logs. Implement in stages; do not label placeholders as functional.

## Security
Private application, authenticated owner and scoped agent access. Validate identity server-side before database access. Never commit secrets, live contact data, client identities or campaign details to this public repository. Keep client configuration in Neon. Enforce assignment, suppression and approval gates. No SMS or live email dispatch by default. No inferred personal retirement intent. Preserve source URL, publication, discovery and effective dates separately. Never treat a proposal as effective.

## Upstream
Reference https://github.com/twentyhq/twenty and its LICENSE. Most of Twenty is AGPLv3, marked enterprise files have commercial terms, and certain packages including twenty-ui are MIT according to the upstream license. Verify exact package license and notices before copying code. This baseline is independently authored; no upstream source copied. The Twenty app skills and SDK target a running Twenty instance, not this independent Worker.

## Acceptance
Database connectivity, authentication, CRUD, client isolation, dedupe, suppression, approval, audit, webhook replay, retry idempotency and end-to-end tests must pass before production. No paid upgrades without owner approval.
