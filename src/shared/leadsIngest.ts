import { neon } from '@neondatabase/serverless';
import { isPlainObject, type ApiResult, type LeadforceApiEnv } from './leadforceApi.ts';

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

export interface SqlExecutor {
  query(text: string, params?: unknown[]): Promise<Record<string, unknown>[]>;
}

function createNeonExecutor(dsn: string): SqlExecutor {
  const sql = neon(dsn);
  return {
    async query(text: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
      const rows = await sql.query(text, params);
      return Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
    },
  };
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

async function ensureIngestTables(db: SqlExecutor): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS leadforce_scraper_runs (
      scraper_run_id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      delivered_count INTEGER NOT NULL DEFAULT 0,
      manual_review_count INTEGER NOT NULL DEFAULT 0,
      rejected_count INTEGER NOT NULL DEFAULT 0,
      received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query(`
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
  `);
}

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

  const { scraper_run_id, client_id, leads, not_delivered } = validated.payload;
  const manualReview = not_delivered?.manual_review ?? 0;
  const rejected = not_delivered?.rejected ?? 0;

  try {
    await ensureIngestTables(db);

    await db.query(
      `INSERT INTO leadforce_scraper_runs (scraper_run_id, client_id, delivered_count, manual_review_count, rejected_count, received_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (scraper_run_id) DO UPDATE SET
         client_id = EXCLUDED.client_id,
         delivered_count = EXCLUDED.delivered_count,
         manual_review_count = EXCLUDED.manual_review_count,
         rejected_count = EXCLUDED.rejected_count,
         received_at = NOW()`,
      [scraper_run_id, client_id, leads.length, manualReview, rejected],
    );

    let insertedIntoLeads = 0;
    for (const lead of leads) {
      const ingestId = `${scraper_run_id}:${lead.lead_id}`;
      await db.query(
        `INSERT INTO leadforce_ingested_leads (
           id, scraper_run_id, client_id, lead_id, lead_name, lead_email,
           school_district, state, source_url, qualification_status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (scraper_run_id, lead_id) DO UPDATE SET
           lead_name = EXCLUDED.lead_name,
           lead_email = EXCLUDED.lead_email,
           school_district = EXCLUDED.school_district,
           state = EXCLUDED.state,
           source_url = EXCLUDED.source_url,
           qualification_status = EXCLUDED.qualification_status`,
        [
          ingestId,
          scraper_run_id,
          client_id,
          String(lead.lead_id),
          lead.lead_name,
          lead.lead_email,
          lead.school_district,
          lead.state,
          lead.source_url,
          lead.qualification_status,
        ],
      );

      // Mirror into primary public.leads table when present without duplicating email
      try {
        const existing = await db.query(
          `SELECT id FROM leads WHERE LOWER(email) = LOWER($1) LIMIT 1`,
          [lead.lead_email],
        );
        if (existing.length === 0) {
          const emailStatus = lead.qualification_status === 'verified' ? 'valid' : lead.qualification_status;
          const leadStatus = lead.qualification_status === 'verified' ? 'QUALIFIED' : 'NEW';
          await db.query(
            `INSERT INTO leads (name, email, email_status, status, state, employer, audience, source_url, source_list)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [
              lead.lead_name,
              lead.lead_email,
              emailStatus,
              leadStatus,
              lead.state || null,
              lead.school_district || null,
              'K-12',
              lead.source_url || null,
              `${client_id}:${scraper_run_id}`,
            ],
          );
          insertedIntoLeads += 1;
        }
      } catch {
        // Primary `leads` table mirror is best-effort if schema differs
      }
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
        not_delivered: {
          manual_review: manualReview,
          rejected,
        },
        receivedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to persist scraper batch';
    return { status: 500, body: { error: message } };
  }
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
      params.push(`%${searchFilter}%`);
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
    const message = err instanceof Error ? err.message : 'Failed to query Neon leads';
    return { status: 500, body: { error: message } };
  }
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
    const message = err instanceof Error ? err.message : 'Crawl API unreachable';
    return { status: 502, body: { error: message } };
  }
}
