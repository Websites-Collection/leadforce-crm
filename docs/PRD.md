# Private owner contact workflow

The owner needs one place to save an educator contact and retrieve it on a later visit. The first release serves one authorized owner. Client assignments organize that owner's records. Client logins and outreach automation are outside this milestone.

## Owner journey

1. Open the private CRM. Cloudflare Access handles sign-in. The Worker checks the signed identity, application audience and owner email before serving the app or API.
2. Open Contacts and choose Add contact. A name is required. Email is optional. When provided, it must be valid and unique across the owner's workspace.
3. Save. A successful database response closes the form. A failed save keeps the form open for correction or retry.
4. Refresh Contacts and search by name or email. The same saved record must appear on desktop and mobile.
5. Use Settings to sign out through Cloudflare Access.

## Implementation and limits

The React cloud build calls the Worker over the same origin. Neon stores one versioned JSON document per authenticated owner. Concurrent saves check the previous version. This design reuses the existing workspace and its backup format. The cloud workspace starts empty. The portable edition uses browser storage and has its own demo.

Each save sends the entire workspace and is limited to 4 MB. Revisit the relational schema before offering separate client accounts or supporting substantially larger contact lists. The current history can be edited with the workspace. It cannot serve as an independent audit trail.

## Acceptance and release

The repeatable browser check builds the cloud frontend and exercises the Worker with local test identities and a disposable PostgreSQL engine. It verifies owner access, denial, persistence, refresh, search, mobile width, duplicate rejection, stale updates and session recovery. Run the existing regression suite alongside it.

Before releasing, verify the hosted Access login and logout, runtime database permissions, persistence in a dedicated Neon test branch, and a backup restore. Production setup and recovery instructions are in [deployment notes](DEPLOYMENT.md). The first workflow adds no hosted service or paid subscription. Live costs depend on the existing Cloudflare and Neon plans.
