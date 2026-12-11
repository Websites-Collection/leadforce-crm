# LeadForce CRM — Implementation Plan

LeadForce CRM is a crisp, light-mode B2B sales agency workspace built for outbound operations, combining Twenty's clean spreadsheet-style record tables, pipeline boards, and sequential workflow patterns with a fast command dashboard for managing client accounts, buying signals, approvals, and integrations.

---

### User Review & Critical Decisions

> [!IMPORTANT]
> **Cloud Persistence & Backend Architecture Alignment**:
> - **Confirmed Choice (Cloud Database & User Accounts)**: Because this environment provisions **Firebase Firestore** and **Firebase Authentication (Google Sign-In)** directly, all CRM records (clients, buying signals, contacts, work queue items, sequences, inbox threads, appointments, and business ledgers) will persist in **Firestore** with per-user security rules and real-time sync.
> - **Workers & Neon Compatibility Layer**: Your note requested independently implementing backend logic using **Cloudflare Workers and Neon** without copying Twenty's AGPLv3 server code. To support both immediate live persistence and your external infrastructure, the Express API server will implement clean, standalone domain endpoints and a configurable **Neon / Cloudflare Workers adapter** (reading optional `NEON_DATABASE_URL` and `CLOUDFLARE_WORKER_URL` environment variables) alongside real health checks for the **Integration Status** panel.
> - **Twenty License Boundary**: Twenty's core server and main app (`twenty-server`, `twenty-front`) are licensed under **AGPLv3**, while `twenty-ui` and `twenty-sdk` are **MIT**. Rather than importing AGPLv3 code or heavy Emotion/Recoil dependencies, we will build clean, independent React + Tailwind components that adopt Twenty's MIT-compatible UX patterns (inline-editable record tables, Table/Kanban view switching, slide-over record drawers, and trigger-action step builders).

- **Confirmed Visual Direction**: Crisp light operational workspace (`#FFFFFF` / `#F8FAFC` canvas, `#0F172A` ink, `1px` hairline borders, `#2563EB` cobalt primary accent, `Plus Jakarta Sans` + `Public Sans` + `JetBrains Mono` tabular numerals).
- **Confirmed Domain Focus**: B2B sales agency and outbound campaigns (signal-driven prospecting, lead verification, outbound sequences, and client retainer reporting for accounts like **Ryan Cahill** and **Alberto Crespo**).
- **Confirmed Scope Depth**: Deep interactive **Dashboard**, **Daily Tasks**, **Approvals**, **Client Workspaces**, **Signals**, **Contacts**, and **Sequences**, with focused, lighter operational sub-pages for **Districts (Territories)**, **Inbox**, **Landing Pages**, **Appointments**, **Reports**, **Billing**, **Expenses**, and **Settings**.

---

### 1. Overview & Core Concept

- **What It Does**: Centralizes an outbound B2B lead-generation agency's daily execution—triaging buying signals, verifying qualified leads, approving outbound email sequences, tracking client pipeline performance, and monitoring infrastructure health from a single command console.
- **Target Audience / Persona**: Agency operators, outbound campaign managers, and account leads running multi-client B2B prospecting engines (e.g., managing outbound pipelines for Ryan Cahill and Alberto Crespo).
- **Key Value**: Eliminates tab-switching between spreadsheets, sequence builders, and client trackers by pairing a high-signal morning work queue with Twenty-style inline-editable tables and instant slide-over record inspection.

---

### 2. User Experience & Visual Design

- **Key User Flows**:
  1. **Sign-In & Workspace Initialization**: Operator signs in via Google (Firebase Auth). On first visit, an explicit **Load Agency Starter Data** action seeds realistic B2B agency records for Ryan Cahill and Alberto Crespo (signals, contacts, work queue tasks, sequences, inbox replies, bookings, and invoices) into their scoped Firestore workspace.
  2. **Command Dashboard Triage (`COMMAND / Dashboard`)**:
     - **Daily Operations Strip**: Three compact tabular KPI metrics (`Signals`, `Leads`, `Bookings`) showing live counts and quick-filter links.
     - **Client Performance**: Side-by-side structured performance summary for **Ryan Cahill** and **Alberto Crespo** (pipeline value, verified leads, meetings booked, reply rate); clicking either opens their dedicated client workspace.
     - **Today's Work Queue**: Interactive operator checklist (`Review buying signals`, `Verify qualified leads`, `Approve email campaigns`, `Respond to inquiries`, plus custom tasks) with one-click status completion, inline approval actions, or opening the slide-over inspection drawer.
     - **Integration Status**: Live connectivity status for **Neon**, **Hermes**, **Sendly**, **Supabase**, and **Cloudflare** backed by server-side health checks (showing explicit `Configured` / `Standby` text labels rather than decorative status dots).
  3. **Twenty-Style Record Management (`Contacts`, `Signals`, `Client Pipelines`)**:
     - **View Switcher**: Toggle seamlessly between dense **Table View** (36–44px compact rows, click-to-edit cells that auto-save on blur/enter) and **Kanban Pipeline View** (stage columns: `Signal Detected` → `Qualified` → `Sequenced` → `Replied` → `Booked`).
     - **Slide-Over Record Drawer**: Selecting any contact, signal, or deal opens a right-hand detail panel with structured metadata fields and tabbed context (`Overview`, `Activity & Notes`, `Sequences`).
     - **Command Menu (`⌘K`)**: Instant keyboard search to jump to any client, contact, signal, or navigation view.
  4. **Campaign & Sub-Page Workflows**:
     - **Sequences**: Visual trigger-to-action sequence steps (`Signal Trigger` → `Enrich` → `Email Step` → `Wait` → `Follow-up`) with variable token chips (`{{first_name}}`, `{{company}}`) and active/paused toggles.
     - **Lighter Sub-Pages**: Clean, focused tables and detail drawers for **Districts (Territories)**, **Inbox** (quick reply composer), **Landing Pages** (conversion metrics + URL status), **Appointments**, **Reports** (CSV export), **Billing**, **Expenses**, and **Settings** (integration endpoint configuration & workspace reset).

- **Visual Identity & Theme**:
  - *Aesthetic Direction*: Crisp, utilitarian Swiss-grid operational SaaS inspired by Twenty and Linear. Flat, single-elevation surfaces separated by `1px` hairline borders (`#E2E8F0`) and generous whitespace—zero nested card borders or drop-shadow clutter.
  - *Color Palette & Mood*:
    - `--background`: `#F8FAFC` (soft cool off-white canvas, 60%)
    - `--surface`: `#FFFFFF` (crisp data surfaces & sidebar, 30%)
    - `--border`: `#E2E8F0` (1px structural hairlines)
    - `--foreground`: `#0F172A` (high-contrast slate ink) & `#475569` (muted metadata)
    - `--primary`: `#2563EB` (cobalt blue, 10% action accent)
    - Semantic states (`#16A34A` nominal, `#D97706` review needed, `#DC2626` blocked/overdue) always paired with explicit text labels.
  - *Typography & Hierarchy*: `Plus Jakarta Sans` for section headings and sidebar structure, `Public Sans` for dense 13–14px UI and table cells, and `JetBrains Mono` with `tabular-nums` for all numeric counts, currency figures, and timestamps. Zero pill badges around static metadata—uses clean typographic separators (`·`).
  - *Layout Structure*: Fixed `248px` left sidebar grouped under `COMMAND`, `CLIENTS`, `INTELLIGENCE`, `CAMPAIGNS`, and `BUSINESS`; single-row top header with contextual breadcrumbs, `⌘K` search trigger, `Workforce` active-operator toggle, and primary `+ New Record` action; fluid main viewport designed for 1440px desktop with responsive drawer collapse on narrow screens.

- **Interactive Feedback & Motion**:
  - Instant optimistic UI updates on inline table edits, queue completions, and Kanban stage moves, with subtle `150ms` ease-out transitions (`transform` and `opacity` only), skeleton loading states matching row geometry, clear empty states with one-click creation CTAs, and inline error banners.

---

### 3. Key Product Decisions & Trade-Offs

- **Decision 1: Twenty Design Adoption Without AGPLv3 Dependencies**
  - *Chosen Approach*: Re-implement Twenty's signature UX patterns (inline-editable spreadsheet tables, Kanban stage boards, slide-over record drawers, sequential trigger-action workflow cards, `⌘K` navigation) natively in React + Tailwind CSS.
  - *Why*: Avoids AGPLv3 copyleft obligations from `twenty-front`/`twenty-server` and eliminates Emotion/Recoil runtime overhead while matching React 19 and Tailwind v4 cleanly.
  - *Alternatives Considered*: Installing `@twentyhq/twenty-ui` directly; passed over due to heavy monorepo peer dependencies and styling system mismatch.

- **Decision 2: Cloud Persistence via Firebase Firestore + Express Integration Bridge**
  - *Chosen Approach*: Use **Firebase Firestore** + **Google Auth** as the primary cloud persistence engine for user-scoped agency data, paired with an Express server API (`server.ts`) that handles real integration health checks and optional **Neon / Cloudflare Workers** proxy forwarding when credentials are provided.
  - *Why*: Delivers immediate, secure, multi-device cloud persistence and user accounts inside AI Studio while honoring the integration status architecture (`Neon`, `Hermes`, `Sendly`, `Supabase`, `Cloudflare`) with real server-side checks instead of mock toggles.
  - *Alternatives Considered*: Browser `localStorage` only (rejected per user's cloud-database choice) or unprovisioned external Neon-only dependency (would block startup without external DB secrets).

- **Decision 3: Depth Allocation Across 16 Sidebar Routes**
  - *Chosen Approach*: Invest deep interactive tooling in **Dashboard**, **Daily Tasks**, **Approvals**, **Clients (Ryan Cahill / Alberto Crespo)**, **Signals**, **Contacts**, and **Sequences**, while delivering fast, clean, single-view ledgers/tables for **Districts**, **Inbox**, **Landing Pages**, **Appointments**, **Reports**, **Billing**, **Expenses**, and **Settings**.
  - *Why*: Matches the user's preference for deep daily operations and queues without bloating secondary business/admin pages.

---

### 4. Technical Architecture & Data Strategy *(Technical Reference)*

- **Architecture & Component Diagram**:

```text
┌───────────────────────────────────────────────────────────────────────────┐
│                         LEADFORCE CRM CLIENT (SPA)                        │
│                                                                           │
│  ┌─────────────────┐   ┌───────────────────────────────────────────────┐  │
│  │  Left Sidebar   │   │  Top Header (Breadcrumbs · ⌘K · Workforce)    │  │
│  │  - Command      │   ├───────────────────────────────────────────────┤  │
│  │  - Clients      │   │  Active Workspace Viewport                    │  │
│  │  - Intelligence │   │  ┌─────────────────────┐ ┌─────────────────┐  │  │
│  │  - Campaigns    │   │  │ Command Dashboard / │ │ Slide-Over      │  │  │
│  │  - Business     │   │  │ Record Table /      │ │ Record Drawer   │  │  │
│  │                 │   │  │ Pipeline Board /    │ │ (Inline Edit +  │  │  │
│  │                 │   │  │ Sequence Steps      │ │  Activity Log)  │  │  │
│  └────────┬────────┘   │  └──────────┬──────────┘ └────────┬────────┘  │  │
│           │            └─────────────┼─────────────────────┼───────────┘  │
└───────────┼──────────────────────────┼─────────────────────┼──────────────┘
            │                          │                     │
            ▼                          ▼                     ▼
┌──────────────────────────────┐     ┌──────────────────────────────────────┐
│ Firebase Auth & Firestore    │     │ Express Backend / Worker Adapter     │
│ - User-scoped workspaces     │     │ - /api/integrations/health           │
│ - Clients, Signals, Contacts │     │ - /api/integrations/verify           │
│ - Queue, Sequences, Inbox    │     │ - Optional Neon / CF Worker proxy    │
│ - Billing, Expenses, Tasks   │     │   forwarding via env vars            │
└──────────────────────────────┘     └──────────────────────────────────────┘
```

- **Data Model & State**:
  - **User Workspace (`workspaces/{uid}`)**: Stores operator profile, workforce mode flag, seeded flag, and integration endpoint metadata (non-secret URLs/labels).
  - **Clients (`clients`)**: `Ryan Cahill`, `Alberto Crespo`, and user-added accounts with monthly retainer, target bookings, active sequence count, and performance summary.
  - **Signals (`signals`)**: B2B outbound buying signals (e.g., `VP Sales Hiring`, `Series B Expansion`, `CRM Migration`, `Outbound Team Scaling`) linked to `clientId`, `district`, `confidence`, `status` (`New`, `Reviewed`, `Converted`, `Dismissed`), and `contactId`.
  - **Contacts / Leads (`contacts`)**: Twenty-style CRM records with `firstName`, `lastName`, `email`, `company`, `title`, `clientId`, `district`, `stage` (`Signal Detected`, `Qualified`, `Sequenced`, `Replied`, `Booked`), `dealValue`, `lastActivityAt`, and inline-editable notes.
  - **Work Queue & Tasks (`tasks`)**: Daily queue items (`Review buying signals`, `Verify qualified leads`, `Approve email campaigns`, `Respond to inquiries`, custom tasks) with `type`, `priority`, `status` (`Pending`, `In Review`, `Approved`, `Completed`), `clientId`, and linked target route/record.
  - **Campaigns (`sequences`, `inquiries`, `landingPages`, `appointments`)**: Multi-step outbound sequences (trigger + ordered action nodes), prospect reply threads, campaign landing page metrics, and scheduled discovery calls.
  - **Business Ledgers (`invoices`, `expenses`)**: Retainer billing records and agency tool/data expenses with real-time totals and CSV export.

- **Interactive Component & State Mapping**:
  - **Auth & Data Provider**: Gates Firestore listeners on `onAuthStateChanged`, validates connection on startup, maps structured permission/network errors to an ErrorBoundary, and enforces strict schema bounds before writes.
  - **Inline Record Table**: Clicking any editable cell activates an inline input/select; `Enter` or `onBlur` issues a targeted `updateDoc` write only when the value changed (avoiding unnecessary writes).
  - **Pipeline Board**: Moving a lead card between stage columns optimistically updates UI state and writes the new `stage` to Firestore.
  - **Work Queue & Approvals**: Clicking `Approve`, `Verify`, or `Complete` mutates the queue item status in Firestore and updates Dashboard counters immediately; clicking `Inspect` opens the relevant record or approval preview in the Slide-Over Drawer.
  - **Integration Health Engine**: Queries the Express backend `/api/integrations/health`, which inspects configured environment/adapter endpoints for Neon, Hermes, Sendly, Supabase, and Cloudflare and returns real HTTP/configuration diagnostics without fabricated metrics.

- **Key Sequences & Integrations**:
  - `GET /api/integrations/health`: Checks real configuration/reachability for Neon (`NEON_DATABASE_URL`), Cloudflare (`CLOUDFLARE_WORKER_URL`), Supabase (`SUPABASE_URL`), Hermes (`HERMES_API_URL`), and Sendly (`SENDLY_API_URL`), returning honest `Configured` / `Not Configured` / `Reachable` status.
  - `POST /api/workers/sync`: Optional Express adapter endpoint forwarding workflow/lead sync payloads to an external Cloudflare Worker or Neon webhook when configured, or returning clear configuration guidance otherwise.
