import { neon } from '@neondatabase/serverless';
import { isPlainObject, type ApiResult, type LeadforceApiEnv } from './leadforceApi.ts';
import { shouldRequireCloudflareAccess } from './cloudflareAccess.ts';

export interface ScrapedLeadInput {
  lead_id: string | number;
  lead_name: string;
  lead_email: string;
  school_district: string;
  state: string;
  source_url: string;
  qualification_status: string;
}

export interface ScraperIngestPayload {
  scraper_run_id: string;
  client_id: string;
  leads: ScrapedLeadInput[];
  not_delivered?: {
    manual_review?: number;
    rejected?: number;
  };
}

export interface NeonLeadRow {
  id: string;
  name: string;
  email: string;
  email_status: string | null;
  status: string | null;
  state: string | null;
  employer: string | null;
  audience: string | null;
  signal: string | null;
  source_url: string | null;
  job_title: string | null;
  source_list: string | null;
  created_at: string | null;
}

export interface ScraperRunRow {
  scraper_run_id: string;
  client_id: string;
  delivered_count: number;
  manual_review_count: number;
  rejected_count: number;
  received_at: string;
}

export interface DistrictAggregateRow {
  district: string;
  state: string;
  totalLeads: number;
  verifiedLeads: number;
}

export interface SqlStatement {
  text: string;
  params?: unknown[];
}

export interface SqlExecutor {
  query(text: string, params?: unknown[]): Promise<Record<string, unknown>[]>;
  /** Runs all statements atomically in one round trip. Optional: tests and simple executors may omit it. */
  transaction?(statements: SqlStatement[]): Promise<Record<string, unknown>[][]>;
}

function createNeonExecutor(dsn: string): SqlExecutor {
  const sql = neon(dsn);
  return {
    async query(text: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
      const rows = await sql.query(text, params);
      return Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
    },
    async transaction(statements: SqlStatement[]): Promise<Record<string, unknown>[][]> {
      const results = await sql.transaction((txn) =>
        statements.map((statement) => txn.query(statement.text, statement.params ?? [])),
      );
      return (results as unknown[]).map((rows) =>
        Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [],
      );
    },
  };
}

async function runAtomically(db: SqlExecutor, statements: SqlStatement[]): Promise<void> {
  if (db.transaction) {
    await db.transaction(statements);
    return;
  }
  for (const statement of statements) {
    await db.query(statement.text, statement.params ?? []);
  }
}

/** Escapes LIKE/ILIKE wildcards so user search text is matched literally. */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function cleanStr(val: unknown, fallback = '', maxLen = 300): string {
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function cleanInt(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, Math.round(val));
  if (typeof val === 'string') {
    const n = Number(val.trim());
    if (Number.isFinite(n)) return Math.max(0, Math.round(n));
  }
  return fallback;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function constantTimeSecretMatch(provided: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(provided)),
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

export function validateScraperIngestPayload(
  rawBody: unknown,
): { ok: true; payload: ScraperIngestPayload } | { ok: false; error: string } {
  if (!isPlainObject(rawBody)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const scraper_run_id = cleanStr(rawBody.scraper_run_id, '', 120);
  const client_id = cleanStr(rawBody.client_id, '', 120);
  if (!scraper_run_id || !client_id) {
    return { ok: false, error: 'scraper_run_id and client_id are required strings.' };
  }

  if (!Array.isArray(rawBody.leads)) {
    return { ok: false, error: 'leads must be an array.' };
  }

  if (rawBody.leads.length > 500) {
    return { ok: false, error: 'Maximum 500 leads per ingest request.' };
  }

  const leads: ScrapedLeadInput[] = [];
  for (let i = 0; i < rawBody.leads.length; i += 1) {
    const item = rawBody.leads[i];
    if (!isPlainObject(item)) {
      return { ok: false, error: `leads[${i}] must be an object.` };
    }
    const lead_id = cleanStr(item.lead_id, '', 80);
    const lead_name = cleanStr(item.lead_name, '', 160);
    const lead_email = cleanStr(item.lead_email, '', 200).toLowerCase();
    if (!lead_id || !lead_name || !lead_email) {
      return {
        ok: false,
        error: `leads[${i}] requires lead_id, lead_name, and lead_email.`,
      };
    }
    if (!EMAIL_PATTERN.test(lead_email)) {
      return { ok: false, error: `leads[${i}].lead_email is not a valid email address.` };
    }
    leads.push({
      lead_id,
      lead_name,
      lead_email,
      school_district: cleanStr(item.school_district, 'Unassigned District', 180),
      state: cleanStr(item.state, '', 16).toUpperCase(),
      source_url: cleanStr(item.source_url, '', 500),
      qualification_status: cleanStr(item.qualification_status, 'unverified', 40).toLowerCase(),
    });
  }

  const notDeliveredRaw = isPlainObject(rawBody.not_delivered) ? rawBody.not_delivered : {};
  return {
    ok: true,
    payload: {
      scraper_run_id,
      client_id,
      leads,
      not_delivered: {
        manual_review: cleanInt(notDeliveredRaw.manual_review, 0),
        rejected: cleanInt(notDeliveredRaw.rejected, 0),
      },
    },
  };
}

const INGEST_TABLE_STATEMENTS: SqlStatement[] = [
  {
    text: `
    CREATE TABLE IF NOT EXISTS leadforce_scraper_runs (
      scraper_run_id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      delivered_count INTEGER NOT NULL DEFAULT 0,
      manual_review_count INTEGER NOT NULL DEFAULT 0,
      rejected_count INTEGER NOT NULL DEFAULT 0,
      received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `,
  },
  {
    text: `
    CREATE TABLE IF NOT EXISTS leadforce_ingested_leads (
      id TEXT PRIMARY KEY,
      scraper_run_id TEXT NOT NULL REFERENCES leadforce_scraper_runs(scraper_run_id) ON DELETE CASCADE,
      client_id TEXT NOT NULL,
      lead_id TEXT NOT NULL,
      lead_name TEXT NOT NULL,
      lead_email TEXT NOT NULL,
      school_district TEXT NOT NULL,
      state TEXT NOT NULL,
      source_url TEXT NOT NULL,
      qualification_status TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (scraper_run_id, lead_id)
    )
  `,
  },
];

export async function handleLeadsIngest(
  rawBody: unknown,
  env: LeadforceApiEnv,
  authHeader?: string | null,
  dbOverride?: SqlExecutor | null,
): Promise<ApiResult> {
  const expectedKey = env.INGEST_API_KEY?.trim();
  if (expectedKey) {
    const provided = (authHeader || '').replace(/^Bearer\s+/i, '').trim();
    if (!provided || !(await constantTimeSecretMatch(provided, expectedKey))) {
      return { status: 401, body: { error: 'Unauthorized: invalid or missing Bearer token.' } };
    }
  } else if (!shouldRequireCloudflareAccess(env)) {
    // Fail closed: without a bearer key, only callers already vetted by Cloudflare Access may write.
    return {
      status: 503,
      body: {
        error:
          'Lead ingest is disabled: set INGEST_API_KEY (or enable REQUIRE_CLOUDFLARE_ACCESS) before accepting scraper batches.',
      },
    };
  }

  const validated = validateScraperIngestPayload(rawBody);
  if (!validated.ok) {
    return { status: 400, body: { error: validated.error } };
  }

  const dsn = env.NEON_DATABASE_URL?.trim();
  const db = dbOverride !== undefined ? dbOverride : dsn ? createNeonExecutor(dsn) : null;
  if (!db) {
    return {
      status: 503,
      body: { error: 'NEON_DATABASE_URL is not configured; cannot persist ingested leads.' },
    };
  }

  const { scraper_run_id, client_id, not_delivered } = validated.payload;
  const manualReview = not_delivered?.manual_review ?? 0;
  const rejected = not_delivered?.rejected ?? 0;

  // Later duplicates of a lead_id replace earlier ones (a single INSERT .. ON CONFLICT
  // cannot touch the same row twice).
  const byLeadId = new Map<string, ScrapedLeadInput>();
  for (const lead of validated.payload.leads) {
    byLeadId.set(String(lead.lead_id), lead);
  }
  const leads = Array.from(byLeadId.values());

  try {
    // One atomic round trip: tables, run row and every lead. A failure leaves nothing half-written.
    await runAtomically(db, [
      ...INGEST_TABLE_STATEMENTS,
      {
        text: `INSERT INTO leadforce_scraper_runs (scraper_run_id, client_id, delivered_count, manual_review_count, rejected_count, received_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (scraper_run_id) DO UPDATE SET
         client_id = EXCLUDED.client_id,
         delivered_count = EXCLUDED.delivered_count,
         manual_review_count = EXCLUDED.manual_review_count,
         rejected_count = EXCLUDED.rejected_count,
         received_at = NOW()`,
        params: [scraper_run_id, client_id, leads.length, manualReview, rejected],
      },
      {
        text: `INSERT INTO leadforce_ingested_leads (
           id, scraper_run_id, client_id, lead_id, lead_name, lead_email,
           school_district, state, source_url, qualification_status
         )
         SELECT u.lead_id_key, $2::text, $3::text, u.lead_id, u.lead_name, u.lead_email,
                u.school_district, u.state, u.source_url, u.qualification_status
         FROM unnest($1::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[], $10::text[])
           AS u(lead_id_key, lead_id, lead_name, lead_email, school_district, state, source_url, qualification_status)
         ON CONFLICT (scraper_run_id, lead_id) DO UPDATE SET
           lead_name = EXCLUDED.lead_name,
           lead_email = EXCLUDED.lead_email,
           school_district = EXCLUDED.school_district,
           state = EXCLUDED.state,
           source_url = EXCLUDED.source_url,
           qualification_status = EXCLUDED.qualification_status`,
        params: [
          leads.map((lead) => `${scraper_run_id}:${lead.lead_id}`),
          scraper_run_id,
          client_id,
          leads.map((lead) => String(lead.lead_id)),
          leads.map((lead) => lead.lead_name),
          leads.map((lead) => lead.lead_email),
          leads.map((lead) => lead.school_district),
          leads.map((lead) => lead.state),
          leads.map((lead) => lead.source_url),
          leads.map((lead) => lead.qualification_status),
        ],
      },
    ]);
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'leads_ingest_failed',
        scraper_run_id,
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    return { status: 500, body: { error: 'Failed to persist scraper batch.' } };
  }

  // Mirror into the primary `leads` table. Kept separate (and reported) because that table's
  // schema is owned elsewhere; a mismatch must not roll back the ingest above.
  let insertedIntoLeads = 0;
  let mirrorError: string | undefined;
  const seenEmails = new Set<string>();
  const mirrorLeads = leads.filter((lead) => {
    if (seenEmails.has(lead.lead_email)) return false;
    seenEmails.add(lead.lead_email);
    return true;
  });
  try {
    const inserted = await db.query(
      `INSERT INTO leads (name, email, email_status, status, state, employer, audience, source_url, source_list)
       SELECT u.name, u.email,
              CASE WHEN u.qualification_status = 'verified' THEN 'valid' ELSE u.qualification_status END,
              CASE WHEN u.qualification_status = 'verified' THEN 'QUALIFIED' ELSE 'NEW' END,
              NULLIF(u.state, ''), NULLIF(u.employer, ''), 'K-12', NULLIF(u.source_url, ''), $6::text
       FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $7::text[])
         AS u(name, email, state, employer, source_url, qualification_status)
       WHERE NOT EXISTS (SELECT 1 FROM leads l WHERE LOWER(l.email) = LOWER(u.email))
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [
        mirrorLeads.map((lead) => lead.lead_name),
        mirrorLeads.map((lead) => lead.lead_email),
        mirrorLeads.map((lead) => lead.state),
        mirrorLeads.map((lead) => lead.school_district),
        mirrorLeads.map((lead) => lead.source_url),
        `${client_id}:${scraper_run_id}`,
        mirrorLeads.map((lead) => lead.qualification_status),
      ],
    );
    insertedIntoLeads = inserted.length;
  } catch (err) {
    mirrorError = 'Mirror into leads table failed; ingested rows are stored in leadforce_ingested_leads.';
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'leads_mirror_failed',
        scraper_run_id,
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  }

  return {
    status: 200,
    body: {
      ok: true,
      storedIn: 'neon',
      scraper_run_id,
      client_id,
      received: leads.length,
      insertedIntoLeads,
      ...(mirrorError ? { mirrorError } : {}),
      not_delivered: {
        manual_review: manualReview,
        rejected,
      },
      receivedAt: new Date().toISOString(),
    },
  };
}

export async function handleLeadsList(
  queryParams: { limit?: string | null; district?: string | null; state?: string | null; search?: string | null },
  env: LeadforceApiEnv,
  dbOverride?: SqlExecutor | null,
): Promise<ApiResult> {
  const dsn = env.NEON_DATABASE_URL?.trim();
  const db = dbOverride !== undefined ? dbOverride : dsn ? createNeonExecutor(dsn) : null;
  if (!db) {
    return {
      status: 200,
      body: {
        configured: false,
        storage: 'none',
        totalLeads: 0,
        verifiedLeads: 0,
        districts: [],
        leads: [],
        runs: [],
      },
    };
  }

  const parsedLimit = Math.min(500, Math.max(1, cleanInt(queryParams.limit, 200)));
  const districtFilter = cleanStr(queryParams.district, '', 180);
  const stateFilter = cleanStr(queryParams.state, '', 16).toUpperCase();
  const searchFilter = cleanStr(queryParams.search, '', 120);

  try {
    const conditions: string[] = [];
    const params: unknown[] = [];
    if (districtFilter) {
      params.push(districtFilter);
      conditions.push(`employer = $${params.length}`);
    }
    if (stateFilter) {
      params.push(stateFilter);
      conditions.push(`UPPER(COALESCE(state, '')) = $${params.length}`);
    }
    if (searchFilter) {
      params.push(`%${escapeLikePattern(searchFilter)}%`);
      const idx = params.length;
      conditions.push(
        `(COALESCE(name, '') ILIKE $${idx} OR COALESCE(email, '') ILIKE $${idx} OR COALESCE(employer, '') ILIKE $${idx} OR COALESCE(job_title, '') ILIKE $${idx})`,
      );
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(parsedLimit);
    const limitParam = `$${params.length}`;

    const [leadRows, summaryRows, districtRows, runRows] = await Promise.all([
      db.query(
        `SELECT id::text AS id, COALESCE(name, '') AS name, COALESCE(email, '') AS email,
                email_status, status, state, employer, audience, signal, source_url, job_title, source_list,
                created_at::text AS created_at
         FROM leads
         ${whereClause}
         ORDER BY created_at DESC NULLS LAST, id DESC
         LIMIT ${limitParam}`,
        params,
      ),
      db.query(
        `SELECT COUNT(*)::int AS total_leads,
                COUNT(*) FILTER (WHERE LOWER(COALESCE(email_status, '')) IN ('valid', 'verified'))::int AS verified_leads
         FROM leads`,
      ),
      db.query(
        `SELECT COALESCE(NULLIF(TRIM(employer), ''), 'Unassigned District') AS district,
                COALESCE(NULLIF(TRIM(state), ''), 'Unknown') AS state,
                COUNT(*)::int AS total_leads,
                COUNT(*) FILTER (WHERE LOWER(COALESCE(email_status, '')) IN ('valid', 'verified'))::int AS verified_leads
         FROM leads
         GROUP BY 1, 2
         ORDER BY total_leads DESC
         LIMIT 50`,
      ),
      db
        .query(
          `SELECT scraper_run_id, client_id, delivered_count, manual_review_count, rejected_count, received_at::text AS received_at
           FROM leadforce_scraper_runs
           ORDER BY received_at DESC
           LIMIT 25`,
        )
        .catch(() => [] as Record<string, unknown>[]),
    ]);

    const summary = summaryRows[0] || {};
    const leads: NeonLeadRow[] = leadRows.map((r) => ({
      id: String(r.id ?? ''),
      name: String(r.name ?? ''),
      email: String(r.email ?? ''),
      email_status: typeof r.email_status === 'string' ? r.email_status : null,
      status: typeof r.status === 'string' ? r.status : null,
      state: typeof r.state === 'string' ? r.state : null,
      employer: typeof r.employer === 'string' ? r.employer : null,
      audience: typeof r.audience === 'string' ? r.audience : null,
      signal: typeof r.signal === 'string' ? r.signal : null,
      source_url: typeof r.source_url === 'string' ? r.source_url : null,
      job_title: typeof r.job_title === 'string' ? r.job_title : null,
      source_list: typeof r.source_list === 'string' ? r.source_list : null,
      created_at: typeof r.created_at === 'string' ? r.created_at : null,
    }));

    const districts: DistrictAggregateRow[] = districtRows.map((d) => ({
      district: String(d.district ?? 'Unassigned District'),
      state: String(d.state ?? ''),
      totalLeads: cleanInt(d.total_leads, 0),
      verifiedLeads: cleanInt(d.verified_leads, 0),
    }));

    const runs: ScraperRunRow[] = runRows.map((r) => ({
      scraper_run_id: String(r.scraper_run_id ?? ''),
      client_id: String(r.client_id ?? ''),
      delivered_count: cleanInt(r.delivered_count, 0),
      manual_review_count: cleanInt(r.manual_review_count, 0),
      rejected_count: cleanInt(r.rejected_count, 0),
      received_at: String(r.received_at ?? ''),
    }));

    return {
      status: 200,
      body: {
        configured: true,
        storage: 'neon',
        totalLeads: cleanInt(summary.total_leads, leads.length),
        verifiedLeads: cleanInt(summary.verified_leads, 0),
        districts,
        leads,
        runs,
      },
    };
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'leads_list_failed',
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    return { status: 500, body: { error: 'Failed to query leads.' } };
  }
}

/**
 * Rejects crawl targets that point at the machine or network the crawler runs in. This blocks
 * literal internal addresses and well-known internal names; it cannot stop a public hostname
 * that resolves to a private IP (DNS rebinding), so the crawl service must also enforce egress rules.
 */
export function isDisallowedCrawlHost(parsed: URL): boolean {
  if (parsed.username || parsed.password) return true;
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return true;

  if (host.startsWith('[')) {
    // IPv6 literal: only global unicast (2000::/3) is allowed; this rejects loopback, ULA,
    // link-local and IPv4-mapped forms.
    return !/^\[[23][0-9a-f]{0,3}:/.test(host);
  }

  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }

  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    !host.includes('.')
  );
}

export async function handleScraperCrawlTrigger(
  rawBody: unknown,
  env: LeadforceApiEnv,
): Promise<ApiResult> {
  if (!isPlainObject(rawBody)) {
    return { status: 400, body: { error: 'Request body must be a JSON object.' } };
  }
  const targetUrl = cleanStr(rawBody.url, '', 500);
  if (!targetUrl) {
    return { status: 400, body: { error: 'url is required.' } };
  }
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { status: 400, body: { error: 'url must use http or https.' } };
    }
    if (isDisallowedCrawlHost(parsed)) {
      return { status: 400, body: { error: 'url must point to a public host.' } };
    }
  } catch {
    return { status: 400, body: { error: 'url is not a valid URL.' } };
  }

  const crawlApiUrl = env.CRAWL_API_URL?.trim();
  if (!crawlApiUrl) {
    return {
      status: 503,
      body: {
        error:
          'CRAWL_API_URL is not configured. Start `python -m service.crawl_api --host 0.0.0.0 --port 8787` and set CRAWL_API_URL.',
      },
    };
  }

  try {
    const endpoint = `${crawlApiUrl.replace(/\/+$/, '')}/crawl`;
    const upstream = await globalThis.fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: targetUrl,
        prompt: cleanStr(rawBody.prompt, 'List all staff names and emails', 500),
        client_id: cleanStr(rawBody.client_id, '', 120),
      }),
      signal: AbortSignal.timeout(30000),
    });
    const text = await upstream.text();
    let body: unknown = { raw: text };
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      // Keep raw text wrapper
    }
    return { status: upstream.ok ? 200 : upstream.status, body };
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'crawl_trigger_failed',
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    return { status: 502, body: { error: 'Crawl API unreachable.' } };
  }
}

async function authorizeCrmMutation(
  env: LeadforceApiEnv,
  authHeader?: string | null,
): Promise<ApiResult | null> {
  const expectedKey = env.INGEST_API_KEY?.trim();
  if (expectedKey) {
    const provided = (authHeader || '').replace(/^Bearer\s+/i, '').trim();
    if (!provided || !(await constantTimeSecretMatch(provided, expectedKey))) {
      return { status: 401, body: { error: 'Unauthorized: invalid or missing Bearer token.' } };
    }
    return null;
  }
  if (!shouldRequireCloudflareAccess(env)) {
    return {
      status: 503,
      body: {
        error:
          'CRM mutation is disabled: set INGEST_API_KEY (or enable REQUIRE_CLOUDFLARE_ACCESS) before writing.',
      },
    };
  }
  return null;
}

export async function handleLeadCreate(
  rawBody: unknown,
  env: LeadforceApiEnv,
  authHeader?: string | null,
  dbOverride?: SqlExecutor | null,
): Promise<ApiResult> {
  const authError = await authorizeCrmMutation(env, authHeader);
  if (authError) return authError;

  if (!isPlainObject(rawBody)) {
    return { status: 400, body: { error: 'Request body must be a JSON object.' } };
  }

  const name = cleanStr(rawBody.name ?? rawBody.full_name, '', 160);
  const email = cleanStr(rawBody.email, '', 200).toLowerCase();
  if (!name || !email || !EMAIL_PATTERN.test(email)) {
    return { status: 400, body: { error: 'Valid name and email are required.' } };
  }

  const company = cleanStr(rawBody.company ?? rawBody.district_name, 'Unassigned District', 180);
  const jobTitle = cleanStr(rawBody.job_title ?? rawBody.title, '', 160);
  const state = cleanStr(rawBody.state, '', 16).toUpperCase();
  const source = cleanStr(rawBody.source, 'district-signal-bot', 120);
  const notes = cleanStr(rawBody.notes, '', 1000);
  const status = cleanStr(rawBody.status, 'QUALIFIED', 60);

  const dsn = env.NEON_DATABASE_URL?.trim();
  const db = dbOverride !== undefined ? dbOverride : dsn ? createNeonExecutor(dsn) : null;
  if (!db) {
    return {
      status: 503,
      body: { error: 'NEON_DATABASE_URL is not configured; cannot create lead.' },
    };
  }

  try {
    const existing = await db.query(
      `SELECT id::text AS id FROM leads WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [email],
    );

    let crmId: string;
    if (existing.length > 0 && existing[0].id) {
      crmId = String(existing[0].id);
      await db.query(
        `UPDATE leads
         SET name = COALESCE(NULLIF($2, ''), name),
             employer = COALESCE(NULLIF($3, ''), employer),
             job_title = COALESCE(NULLIF($4, ''), job_title),
             state = COALESCE(NULLIF($5, ''), state),
             signal = COALESCE(NULLIF($6, ''), signal)
         WHERE id::text = $1`,
        [crmId, name, company, jobTitle, state, notes],
      );
    } else {
      const inserted = await db.query(
        `INSERT INTO leads (name, email, email_status, status, state, employer, audience, job_title, signal, source_list)
         VALUES ($1, $2, 'valid', $3, NULLIF($4, ''), NULLIF($5, ''), 'K-12', NULLIF($6, ''), NULLIF($7, ''), $8)
         RETURNING id::text AS id`,
        [name, email, status, state, company, jobTitle, notes, source],
      );
      crmId = String(inserted[0]?.id ?? '');
    }

    if (notes && crmId) {
      await db
        .query(
          `INSERT INTO leadforce_activities (lead_id, activity_type, subject, body, send_requested, status)
           VALUES ($1, 'note', 'Signal Context', $2, FALSE, 'logged')`,
          [crmId, notes],
        )
        .catch(() => {});
    }

    return {
      status: 200,
      body: {
        ok: true,
        id: crmId,
        crm_id: crmId,
        email,
        status,
      },
    };
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'lead_create_failed',
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    return { status: 500, body: { error: 'Failed to create or update lead.' } };
  }
}

export async function handleLeadUpdateStatus(
  leadIdParam: string | null,
  rawBody: unknown,
  env: LeadforceApiEnv,
  authHeader?: string | null,
  dbOverride?: SqlExecutor | null,
): Promise<ApiResult> {
  const authError = await authorizeCrmMutation(env, authHeader);
  if (authError) return authError;

  if (!isPlainObject(rawBody)) {
    return { status: 400, body: { error: 'Request body must be a JSON object.' } };
  }

  const leadId = cleanStr(leadIdParam ?? rawBody.lead_id ?? rawBody.crm_id, '', 120);
  const status = cleanStr(rawBody.status, '', 80);
  const note = cleanStr(rawBody.note, '', 1000);
  if (!leadId || !status) {
    return { status: 400, body: { error: 'lead_id and status are required.' } };
  }

  const dsn = env.NEON_DATABASE_URL?.trim();
  const db = dbOverride !== undefined ? dbOverride : dsn ? createNeonExecutor(dsn) : null;
  if (!db) {
    return {
      status: 503,
      body: { error: 'NEON_DATABASE_URL is not configured; cannot update lead status.' },
    };
  }

  try {
    const updated = await db.query(
      `UPDATE leads SET status = $2 WHERE id::text = $1 RETURNING id::text AS id`,
      [leadId, status],
    );
    if (note) {
      await db
        .query(
          `INSERT INTO leadforce_activities (lead_id, activity_type, subject, body, send_requested, status)
           VALUES ($1, 'note', $2, $3, FALSE, 'logged')`,
          [leadId, `Status: ${status}`, note],
        )
        .catch(() => {});
    }

    return {
      status: 200,
      body: {
        ok: true,
        id: leadId,
        updated: updated.length > 0,
        status,
      },
    };
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'lead_status_update_failed',
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    return { status: 500, body: { error: 'Failed to update lead status.' } };
  }
}

export async function handleActivityCreate(
  rawBody: unknown,
  env: LeadforceApiEnv,
  authHeader?: string | null,
  dbOverride?: SqlExecutor | null,
): Promise<ApiResult> {
  const authError = await authorizeCrmMutation(env, authHeader);
  if (authError) return authError;

  if (!isPlainObject(rawBody)) {
    return { status: 400, body: { error: 'Request body must be a JSON object.' } };
  }

  const leadId = cleanStr(rawBody.lead_id ?? rawBody.crm_id, '', 120);
  const activityType = cleanStr(rawBody.type ?? rawBody.activity_type, '', 40).toLowerCase();
  const subject = cleanStr(rawBody.subject, '', 300);
  const body = cleanStr(rawBody.body, '', 4000);
  const sendRequested = rawBody.send === true;

  if (!leadId || !activityType) {
    return { status: 400, body: { error: 'lead_id and type are required.' } };
  }

  const dsn = env.NEON_DATABASE_URL?.trim();
  const db = dbOverride !== undefined ? dbOverride : dsn ? createNeonExecutor(dsn) : null;
  if (!db) {
    return {
      status: 503,
      body: { error: 'NEON_DATABASE_URL is not configured; cannot log activity.' },
    };
  }

  try {
    const inserted = await db.query(
      `INSERT INTO leadforce_activities (lead_id, activity_type, subject, body, send_requested, status)
       VALUES ($1, $2, NULLIF($3, ''), NULLIF($4, ''), $5, 'logged')
       RETURNING id::text AS id`,
      [leadId, activityType, subject, body, sendRequested],
    );

    return {
      status: 200,
      body: {
        ok: true,
        id: String(inserted[0]?.id ?? ''),
        lead_id: leadId,
        type: activityType,
        // Leadforce logs activities only; email sending is handled by pipeline/Activepieces
        sent: false,
      },
    };
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'activity_create_failed',
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    return { status: 500, body: { error: 'Failed to log activity.' } };
  }
}

