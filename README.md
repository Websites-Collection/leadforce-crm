# LeadForce CRM

**Private, intelligence-driven CRM for educator-retirement outreach and daily client operations.**

`v0.1.0 · Development foundation` · React · Cloudflare Workers · Neon PostgreSQL

LeadForce is an independent application inspired by [Twenty CRM](https://github.com/twentyhq/twenty). It is not a Twenty installation or SDK-compatible plugin. The goal is to replace recurring CRM licensing costs with an owner-controlled, cloud-hosted application focused on the actual business workflow.

## Product preview

> **Design concepts — not live screenshots.** The visuals below describe the intended UI. Sample records are fictional; metrics are intentionally unavailable. Only the initial dashboard shell and navigation currently exist in code.

### Command center

![Command center concept](docs/previews/dashboard.svg)

### Lead qualification pipeline

![Planned lead pipeline concept](docs/previews/pipeline.svg)

### System architecture

![Proposed Cloudflare and Neon architecture](docs/previews/architecture.svg)

## Current implementation

| Module | Status |
| --- | --- |
| React dashboard shell and sidebar | Source written |
| Neon health endpoint | Source written; not connected or tested |
| Initial CRM SQL migration | Drafted; not applied |
| Baseline static checks | Written; not yet executed |
| Authentication, client permissions | Planned |
| Contact CRUD, CSV import/export and Kanban | Planned |
| Retirement intelligence and approval center | Planned |
| Campaigns, inbox, bookings, billing and agents | Planned |
| Cloudflare deployment | Not deployed or verified |

No actual CRM records or live email dispatch are configured by this baseline.

## Operational workflow

Official source → retirement signal review → client territory and audience qualification → contact verification and deduplication → suppression check → owner approval → approved email sequence → reply or confirmed booking → follow-up and reporting.

Preserve publication, discovery and effective dates independently. Never infer an individual's retirement intent from an institutional signal. Keep client assignments separate and stop sequences on opt-out, bounce, reply or confirmed booking. SMS is out of scope. Dispatch remains disabled until integration and approval tests pass.

## Stack and ownership

- **Frontend:** React and Vite; independent Twenty-inspired components and views.
- **API:** Cloudflare Workers; Static Assets for the compiled frontend.
- **Database:** Neon PostgreSQL via the Neon serverless driver.
- **Security:** Cloudflare Access and server-side authorization are planned production requirements.
- **Integrations:** Supabase for research, Sendly for approved email, Hermes/MCP for agents, Reoon for verification, Calendly for bookings; all require separate configuration and testing.
- **Automation:** Cloudflare Cron, Workflows and Queues only as needed.

No Docker, WSL, Redis or Twenty server is required by the target architecture. The target is zero recurring CRM license fees, not a guarantee of free infrastructure or external API usage.

## Developer preview

For development only, with a compatible Node.js installation:

```sh
npm install
npm test
npm run dev
```

The Vite preview displays the shell; the API is not started by this command. Build static assets with `npm run build`. See [deployment gates](docs/DEPLOYMENT.md) before deploying. A complete Cloudflare deployment configuration, production authentication, database provisioning and integration tests remain outstanding.

## Repository guide

```text
src/                   React interface
worker/                Worker entry point
database/              Initial SQL migration
tests/                 Baseline static checks
docs/
  ARCHITECTURE.md      Scope and acceptance requirements
  DEPLOYMENT.md        Deployment and security gates
  previews/            Editable SVG design concepts
```

## Security and licensing

Never commit credentials, private client configurations, contact lists or operational records. Store secrets server-side and restrict every production hostname before enabling CRM data access. This repository is currently public; use private configuration for business data.

The current application is independently authored; no Twenty source code is included. Review [Twenty's upstream license](https://github.com/twentyhq/twenty/blob/main/LICENSE) and any package-specific notices before reusing components. No license for LeadForce itself has been selected in this baseline.

## Roadmap

1. Secure Worker deployment and dedicated Neon database.
2. Client and contact management, verified signals, searchable tables and pipeline.
3. Approval gates, suppression, Sendly and five-day sequences.
4. Landing pages, inbox, appointments and agent integration.
5. Reporting, billing, audit and end-to-end acceptance tests.

See [architecture and acceptance requirements](docs/ARCHITECTURE.md). No module should be described as production-ready until its required tests pass.
