# LeadForce CRM

A CRM for a B2B outbound agency: client pipelines, buying signals, approvals, sequences and integration health. It is a React app served by Express locally and by a Cloudflare Worker when deployed.

![Daily Operations dashboard](docs/images/dashboard.png)

| Buying signals | Contacts and pipeline | Outbound sequences |
|---|---|---|
| ![Buying signals view](docs/images/signals.png) | ![Contacts view](docs/images/contacts.png) | ![Outbound sequences view](docs/images/sequences.png) |

<sub>Screenshots show an empty local workspace with no integrations configured.</sub>

## Architecture

```mermaid
flowchart LR
    UI["React app<br/>(Vite, Tailwind)"]

    subgraph Storage["Workspace records"]
        FS[("Firestore<br/>Google sign-in")]
        LS[("localStorage<br/>local workspace")]
    end

    subgraph API["API under /api"]
        EX["Express<br/>server.ts (local)"]
        CF["Cloudflare Worker<br/>src/worker.ts"]
    end

    SH["Shared handlers<br/>src/shared"]
    NEON[("Neon Postgres<br/>ingested leads")]
    AI["AI providers<br/>with offline fallback"]
    PY["python-agent<br/>scraper and sync"]
    TW["Twenty CRM"]

    UI --> FS
    UI --> LS
    UI --> EX
    UI --> CF
    EX --> SH
    CF --> SH
    SH --> NEON
    SH --> AI
    PY --> SH
    PY --> TW
```

The agent endpoints try each configured AI provider in this order: Gemini, Ollama Cloud, a Hermes (OpenAI-compatible) gateway, then Cloudflare Workers AI. If none answers, a deterministic local fallback replies.

## Outreach pipeline

This is the target workflow. Colours show how much of it exists today.

```mermaid
flowchart TD
    A[Daily retirement signal search] --> B[Verify official sources]
    B --> C[Classify retirement signals]
    C --> D[Match eligible client]
    D --> E[Generate landing page]
    D --> F[Extract targeted professional leads]
    E --> G[Deploy landing page]
    F --> H[Enrich and verify emails]
    H --> I[Local CRM]
    G --> J[Campaign review and approval]
    I --> J
    J --> K[Sendly 5-day drip campaign]
    K --> L{Lead response}
    L -->|Appointment| M[Stop drip and record booking]
    L -->|Reply| N[Manual follow-up]
    L -->|Unsubscribe| O[Permanent suppression]
    L -->|No response| P[End sequence]

    classDef built fill:#1f7a4d,stroke:#14532d,color:#ffffff
    classDef partial fill:#a16207,stroke:#713f12,color:#ffffff
    classDef planned fill:#e5e7eb,stroke:#6b7280,color:#111827,stroke-dasharray:5 5

    class I,J,N built
    class C,D,E,F,M partial
    class A,B,G,H,K,L,O,P planned
```

| Colour | Meaning |
|---|---|
| Green | Built |
| Amber | Partly built: signals are scored and assigned to clients but not classified as retirement signals, landing pages are records only, leads arrive through the scraper bridge and ingest API, and bookings are recorded by hand |
| Grey, dashed | Not built yet |

## Run locally

Requires Node.js.

```bash
npm install
cp .env.example .env.local   # then fill in only what you use
npm run dev
```

Open <http://localhost:3000> and choose **Open Local Workspace**, or sign in with Google to sync through Firestore. Every integration is optional.

The server listens on `127.0.0.1` only. Containers and hosted previews need `HOST=0.0.0.0`.

## Configuration

Set these in `.env.local`, which Git ignores. **Never commit it.** [.env.example](.env.example) lists every option.

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY`, `OLLAMA_API_KEY`, `HERMES_AI_BASE_URL` | Live AI providers |
| `NEON_DATABASE_URL` | Store and list ingested leads |
| `INGEST_API_KEY` | Require a Bearer token on `POST /api/leads/ingest` |
| `CRAWL_API_URL` | Crawl service used by `POST /api/scraper/crawl` |
| `REQUIRE_CLOUDFLARE_ACCESS`, `CF_ACCESS_AUD`, `CF_ACCESS_TEAM_DOMAIN` | Cloudflare Access sign-in. Required unless `REQUIRE_CLOUDFLARE_ACCESS` is explicitly `false`/`0`/`off`/`no` (the loopback dev server defaults to `false`) |

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Local server with hot reload |
| `npm run lint` | Type-check the app and the Worker |
| `npm run build` | Production build into `dist/` |
| `npx tsx --test src/lib/*.test.ts` | JavaScript tests |
| `npm run cf:dev` | Run the Worker locally with Wrangler |
| `npm run cf:deploy` | Build and deploy to Cloudflare |

The Python agent has its own setup and tests in [python-agent/README.md](python-agent/README.md).

### Retirement email review

Open Campaigns → Sequences → Email automation. Choose a verified, qualified educator with an active advisor, confirm the work state and complete the evidence, eligibility, mailbox, suppression, calendar and content checks. Ryan is CA only. Alberto's protected Worker lookup compares exact normalized district names with the private CA and TX lists. The December 2026 snapshot excludes 11 unresolved CA rows, Calvert and La Pryor, and includes the La Feria alias. Review eligibility again before expanding coverage. An unavailable lookup holds the draft.

The five-day sequence contains internal copy on days 1, 3 and 5 and manual checks on days 2 and 4. Review drafts have no send action, timer, or provider connection. Confirm truthful sender identity, booking, disclosures and opt-out separately. Reply, booking and duplicate checks use the loaded workspace. Enter external stops in the campaign event menu and confirm suppression with the provider. Local mode stores drafts in that browser. No external inbox sync or shared cross-workspace lock is implied.

Verify with npm run lint, npm test, npm run build and Wrangler deploy --dry-run. Smoke test /?route=sequences, verify unsigned territory requests are denied and confirm draft persistence with isolated records. For rollback use the preceding Worker version. No database migration is required.
