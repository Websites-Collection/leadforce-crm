-- Enforce one row per email (case-insensitive) in the primary `leads` table.
--
-- Why: scraper ingest mirrors new leads into `leads` with a "does this email exist?" check.
-- Two concurrent ingests can both pass that check and insert the same email. This index makes
-- the database the source of truth; the ingest statement uses `ON CONFLICT DO NOTHING`, so a
-- race is skipped instead of failing the request.
--
-- Run each step as its own statement (CREATE INDEX CONCURRENTLY cannot run inside a
-- transaction block, so do not wrap this file in BEGIN/COMMIT).

-- 1. Preflight. This must return zero rows. Any row listed is an email stored more than once.
SELECT LOWER(email) AS email_lower, COUNT(*) AS copies, ARRAY_AGG(id ORDER BY id) AS ids
FROM leads
WHERE email IS NOT NULL
GROUP BY LOWER(email)
HAVING COUNT(*) > 1
ORDER BY copies DESC;

-- 2. If step 1 returned rows, resolve them first (merge or delete the extra rows after checking
--    which one downstream data points at). The index cannot be built while duplicates exist.

-- 3. Build the index without blocking writes.
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS leads_email_lower_key
  ON leads (LOWER(email));

-- Note: if a CONCURRENTLY build fails (for example because duplicates still existed), Postgres
-- leaves an INVALID index behind, and `IF NOT EXISTS` will then silently skip re-creating it.
-- Check with:
--   SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;
-- then `DROP INDEX CONCURRENTLY leads_email_lower_key;` and re-run step 3.
