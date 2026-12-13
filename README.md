# LeadForce CRM

A private, single-owner workspace for educator outreach. LeadForce is an independent React application inspired by Twenty. It does not require a Twenty server or account.

## Start here

Open the downloaded LeadForce.html in a recent desktop browser. The first view contains fictional records. Select **Use my workspace** for a separate empty workspace. Return to the demo using the workspace switcher above the menu.

1. Add a client and any organizations or districts you work with.
2. Add a contact or choose **Import**. CSV files need an email column. Include name, role, organization, phone, notes and stage when available. The importer also accepts a lead workflow JSON array or an object containing a leads array. Select the destination client for each batch. Imported company names are text until linked to an organization.
3. Open a contact to add a task, book an appointment, log an interaction or write a draft. Assign a client and manually verify the email before approving a draft. Eligible contact stages are Contacted and Qualified.
4. For reusable copy, create a campaign template with {first} and {organization}. Select the contact and then the campaign on a blank draft. Save, review in **Approvals** and approve or reject. No messages are sent.
5. Save a private JSON backup in **Settings** regularly. CSV exports contain only the current contact selection. Restoring a JSON backup replaces workspace records and preserves previously suppressed addresses.

Local records are stored unencrypted in this browser profile. Use a trusted device. Changing the file location, browser, device or browser data can make local records unavailable. The HTML file itself does not contain your edits. The local edition has no multi-user access control or automatic sync.

## Scope

The dashboard uses current records. The chart groups contacts by creation day and counts how many are currently qualified. Pipeline supports dragging or selecting stages. Record source, publication, discovery and effective dates independently. A district announcement never establishes individual retirement intent.

Client filters separate views for the owner. Email uniqueness and opt-out or bounce suppression apply across clients. Replies and bookings also block approval. Verification, inbox events, research, billing, agent runs, sequence plans and landing page tracking are manual. No remote scraping, automated email, SMS, payment processing, page hosting or calendar sync is enabled.

## Build

Use Node 24 with npm. Run `npm ci`, `npm test`, then `npm run dev` for local storage. `npm run build` creates the local web app in dist. `npm run portable` creates dist/LeadForce.html. Copy it out before the next build. `npm run build:cloud` creates a separate build that requires the authenticated Worker. See [deployment notes](docs/DEPLOYMENT.md).

Do not commit live records, backups or credentials. No LeadForce project license has been selected. Bundled dependencies retain their own licenses.

## Private owner workflow

In the cloud edition, sign in through Cloudflare Access, open **Contacts**, choose **Add contact**, and save. Refresh the page and search by name or email. Open **Settings** to sign out.

Run `npm run test:workflow` with Chromium installed to exercise the compiled cloud frontend, Worker authorization and PostgreSQL persistence together. Set `CHROMIUM_PATH` when using a browser outside the standard system path. The check uses synthetic records and disposable local services. See the [workflow requirements](docs/PRD.md) and [deployment notes](docs/DEPLOYMENT.md).
