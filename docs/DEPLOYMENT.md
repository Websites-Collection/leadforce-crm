# Private cloud edition

The portable and default Vite builds save locally. Only the cloud build uses the Worker. This is a deployment candidate. Live Cloudflare Access and Neon have not been verified.

1. Use a dedicated Neon branch. Apply database/002_workspace.sql with an administrative role. Grant the runtime role schema usage and only SELECT, INSERT and UPDATE on crm.workspaces. The earlier 001 migration is an independent relational draft and is not used by this edition.
2. Configure a private Cloudflare Access application and allow only the owner on every hostname. Keep workers.dev and preview URLs off. Set Worker bindings DATABASE_URL, ACCESS_ISSUER (the HTTPS team domain without a trailing slash), ACCESS_AUD (application audience) and OWNER_EMAIL. Store all values outside Git. No client environment variables carry credentials.
3. With npm dependencies installed, use Wrangler 4 and wrangler.jsonc. Its custom build runs npm run build:cloud. Check the dry run before publishing. The Worker runs before static assets and requires a signed Cloudflare Access assertion. There is no anonymous API fallback.
4. Before using real data, check signed-in and denied access on each route, GET /api/health, a disposable workspace save and reload, stale revision rejection, suppression retention and recovery from a backup. Do not enable delivery or integrations without separate authorization and integration tests.

The authenticated Access subject owns one JSONB document, limited to 4 MB per update. Revisions guard concurrent writes. Clients are filters for the same owner, not separate logins. History is the most recent 500 edits and is not an immutable audit log. The cloud edition starts with an empty workspace. Move a local workspace through Settings backup and restore only on a trusted private deployment.

## Ollama drafting

Set OLLAMA_API_KEY as a server-only Worker secret alongside DATABASE_URL. For development, use the server environment or the ignored .env file. Never use a VITE_ prefix. With Node 24 run `npm run test:ollama` to make one live request through the same handler as the authenticated POST /api/ollama route. This test calls the handler directly, without an Access login or Neon connection.

In the cloud build, open Approvals, add a draft and expand **Draft with Ollama**. Only the entered prompt goes to glm-5.3-flash. Review the reply before inserting it. Insertion appends to the message and leaves saving and approval to the owner. The offline edition does not include this integration.

## Staging verification

The staging Worker name is `leadforce-crm-staging`. A dedicated Cloudflare Access application was created for its workers.dev hostname using the existing LeadForce owner policy. The Worker bundle passed a Wrangler dry run. Hosted sign-in, sign-out and database verification are pending. The private repository branch is `staging/owner-contact-workflow`.

The browser workflow test downloads a JSON backup through Settings, restores it into an empty disposable database through the same interface, refreshes, and confirms the original contact is searchable. It uses no hosted database credentials.
