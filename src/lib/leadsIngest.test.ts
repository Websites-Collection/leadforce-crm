import test from 'node:test';
import assert from 'node:assert/strict';
import {
  handleLeadsIngest,
  escapeLikePattern,
  handleLeadsList,
  handleScraperCrawlTrigger,
  isDisallowedCrawlHost,
  validateScraperIngestPayload,
  type SqlExecutor,
} from '../shared/leadsIngest';

test('validateScraperIngestPayload accepts the exact scraper contract and rejects invalid payloads', () => {
  const valid = validateScraperIngestPayload({
    scraper_run_id: 'run_001',
    client_id: 'CLIENT_UUID',
    leads: [
      {
        lead_id: 12345,
        lead_name: 'Example Educator',
        lead_email: 'Educator@Example.org',
        school_district: 'Example District',
        state: 'ca',
        source_url: 'https://example.org/staff',
        qualification_status: 'verified',
      },
    ],
    not_delivered: { manual_review: 11, rejected: 1 },
  });

  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.payload.scraper_run_id, 'run_001');
    assert.equal(valid.payload.leads[0].lead_email, 'educator@example.org');
    assert.equal(valid.payload.leads[0].state, 'CA');
    assert.equal(valid.payload.not_delivered?.manual_review, 11);
    assert.equal(valid.payload.not_delivered?.rejected, 1);
  }

  for (const bad of [null, {}, { scraper_run_id: 'r1' }, { scraper_run_id: 'r1', client_id: 'c1', leads: 'nope' }]) {
    const res = validateScraperIngestPayload(bad);
    assert.equal(res.ok, false);
  }
});

test('handleLeadsIngest enforces optional INGEST_API_KEY and persists batch via SqlExecutor', async () => {
  const executed: Array<{ text: string; params: unknown[] }> = [];
  const mockDb: SqlExecutor = {
    async query(text, params = []) {
      executed.push({ text, params });
      if (/INSERT INTO leads \(/i.test(text)) {
        return [{ id: 1 }];
      }
      return [];
    },
  };

  const payload = {
    scraper_run_id: 'run_001',
    client_id: 'client_ca_k12',
    leads: [
      {
        lead_id: 12345,
        lead_name: 'Example Educator',
        lead_email: 'educator@example.org',
        school_district: 'Example District',
        state: 'CA',
        source_url: 'https://example.org/staff',
        qualification_status: 'verified',
      },
    ],
    not_delivered: { manual_review: 11, rejected: 1 },
  };

  const unauth = await handleLeadsIngest(payload, { INGEST_API_KEY: 'secret-token' }, null, mockDb);
  assert.equal(unauth.status, 401);

  const ok = await handleLeadsIngest(
    payload,
    { INGEST_API_KEY: 'secret-token' },
    'Bearer secret-token',
    mockDb,
  );
  assert.equal(ok.status, 200);
  const body = ok.body as {
    ok: boolean;
    storedIn: string;
    received: number;
    insertedIntoLeads: number;
    not_delivered: { manual_review: number; rejected: number };
  };
  assert.equal(body.ok, true);
  assert.equal(body.storedIn, 'neon');
  assert.equal(body.received, 1);
  assert.equal(body.insertedIntoLeads, 1);
  assert.deepEqual(body.not_delivered, { manual_review: 11, rejected: 1 });
  assert.ok(executed.some((q) => /INSERT INTO leadforce_scraper_runs/i.test(q.text)));
  assert.ok(executed.some((q) => /INSERT INTO leadforce_ingested_leads/i.test(q.text)));
  assert.ok(executed.some((q) => /INSERT INTO leads/i.test(q.text)));
});

test('handleLeadsList returns empty unconfigured payload when Neon is absent and maps rows when present', async () => {
  const emptyRes = await handleLeadsList({}, {});
  assert.equal(emptyRes.status, 200);
  assert.equal((emptyRes.body as { configured: boolean }).configured, false);

  const mockDb: SqlExecutor = {
    async query(text) {
      if (/GROUP BY 1, 2/i.test(text)) {
        return [{ district: 'Azusa Unified School District', state: 'CA', total_leads: 336, verified_leads: 336 }];
      }
      if (/COUNT\(\*\)::int AS total_leads/i.test(text)) {
        return [{ total_leads: 785, verified_leads: 785 }];
      }
      if (/FROM leadforce_scraper_runs/i.test(text)) {
        return [
          {
            scraper_run_id: 'run_001',
            client_id: 'client_ca_k12',
            delivered_count: 1,
            manual_review_count: 11,
            rejected_count: 1,
            received_at: '2026-12-12T00:00:00Z',
          },
        ];
      }
      return [
        {
          id: '42',
          name: 'Educator One',
          email: 'one@district.edu',
          email_status: 'valid',
          status: 'NURTURE',
          state: 'CA',
          employer: 'Azusa Unified School District',
          audience: 'K-12',
          signal: null,
          source_url: 'https://district.edu/staff',
          job_title: 'Teacher K-8',
          source_list: 'ca_leads_sorted',
          created_at: '2026-12-11T00:00:00Z',
        },
      ];
    },
  };

  const res = await handleLeadsList({ limit: '50', state: 'ca' }, {}, mockDb);
  assert.equal(res.status, 200);
  const body = res.body as {
    configured: boolean;
    totalLeads: number;
    verifiedLeads: number;
    districts: Array<{ district: string }>;
    leads: Array<{ id: string; email: string }>;
    runs: Array<{ scraper_run_id: string }>;
  };
  assert.equal(body.configured, true);
  assert.equal(body.totalLeads, 785);
  assert.equal(body.verifiedLeads, 785);
  assert.equal(body.districts[0].district, 'Azusa Unified School District');
  assert.equal(body.leads[0].email, 'one@district.edu');
  assert.equal(body.runs[0].scraper_run_id, 'run_001');
});

test('handleScraperCrawlTrigger validates URL and reports 503 when CRAWL_API_URL is unset', async () => {
  const bad = await handleScraperCrawlTrigger({ url: 'ftp://invalid' }, {});
  assert.equal(bad.status, 400);

  const unconfigured = await handleScraperCrawlTrigger({ url: 'https://school.example/staff' }, {});
  assert.equal(unconfigured.status, 503);
});

const sampleLead = {
  lead_id: 1,
  lead_name: 'Example Educator',
  lead_email: 'educator@example.org',
  school_district: 'Example District',
  state: 'CA',
  source_url: 'https://example.org/staff',
  qualification_status: 'verified',
};

test('handleLeadsIngest fails closed when no INGEST_API_KEY is set and Access is switched off', async () => {
  const mockDb: SqlExecutor = {
    async query() {
      throw new Error('must not touch the database');
    },
  };
  const payload = { scraper_run_id: 'r1', client_id: 'c1', leads: [sampleLead] };

  const closed = await handleLeadsIngest(payload, { REQUIRE_CLOUDFLARE_ACCESS: 'false' }, null, mockDb);
  assert.equal(closed.status, 503);

  const viaAccess = await handleLeadsIngest(payload, { REQUIRE_CLOUDFLARE_ACCESS: 'true' }, null, {
    async query() {
      return [{ id: 1 }];
    },
  });
  assert.equal(viaAccess.status, 200);
});

test('handleLeadsIngest writes a whole batch in one transaction with constant statement count', async () => {
  const transactions: Array<Array<{ text: string; params?: unknown[] }>> = [];
  const queries: string[] = [];
  const mockDb: SqlExecutor = {
    async query(text) {
      queries.push(text);
      return [{ id: 1 }, { id: 2 }];
    },
    async transaction(statements) {
      transactions.push(statements);
      return statements.map(() => []);
    },
  };
  const leads = Array.from({ length: 500 }, (_, i) => ({
    ...sampleLead,
    lead_id: i,
    lead_email: `u${i}@example.org`,
  }));
  const res = await handleLeadsIngest(
    { scraper_run_id: 'r1', client_id: 'c1', leads },
    { INGEST_API_KEY: 'k' },
    'Bearer k',
    mockDb,
  );
  assert.equal(res.status, 200);
  assert.equal(transactions.length, 1);
  assert.equal(transactions[0].length, 4); // 2 DDL + run row + leads
  assert.equal(queries.length, 1); // single mirror statement for all 500 leads
  assert.match(queries[0], /ON CONFLICT DO NOTHING/); // tolerate the leads(LOWER(email)) unique index
  assert.equal((res.body as { received: number }).received, 500);
});

test('handleLeadsIngest de-duplicates repeated lead ids and reports mirror failures without losing the ingest', async () => {
  const seen: Array<{ text: string; params?: unknown[] }> = [];
  const mockDb: SqlExecutor = {
    async query(text, params) {
      seen.push({ text, params });
      if (/INSERT INTO leads \(/i.test(text)) throw new Error('relation "leads" does not exist');
      return [];
    },
  };
  const res = await handleLeadsIngest(
    {
      scraper_run_id: 'r1',
      client_id: 'c1',
      leads: [sampleLead, { ...sampleLead, lead_name: 'Updated Name' }],
    },
    { INGEST_API_KEY: 'k' },
    'Bearer k',
    mockDb,
  );
  assert.equal(res.status, 200);
  const body = res.body as { received: number; insertedIntoLeads: number; mirrorError?: string };
  assert.equal(body.received, 1);
  assert.equal(body.insertedIntoLeads, 0);
  assert.match(body.mirrorError ?? '', /Mirror into leads table failed/);
  const ingestStatement = seen.find((q) => /INSERT INTO leadforce_ingested_leads/i.test(q.text));
  assert.deepEqual((ingestStatement?.params?.[4] as string[]), ['Updated Name']);
});

test('handleLeadsIngest hides database error details from the response', async () => {
  const res = await handleLeadsIngest(
    { scraper_run_id: 'r1', client_id: 'c1', leads: [sampleLead] },
    { INGEST_API_KEY: 'k' },
    'Bearer k',
    {
      async query() {
        throw new Error('password authentication failed for user "neondb_owner"');
      },
    },
  );
  assert.equal(res.status, 500);
  assert.doesNotMatch(JSON.stringify(res.body), /neondb_owner|password/);
});

test('validateScraperIngestPayload rejects malformed lead emails', () => {
  const res = validateScraperIngestPayload({
    scraper_run_id: 'r1',
    client_id: 'c1',
    leads: [{ ...sampleLead, lead_email: 'not-an-email' }],
  });
  assert.equal(res.ok, false);
});

test('isDisallowedCrawlHost blocks internal targets and allows public hosts', () => {
  const blocked = [
    'http://localhost/x',
    'http://127.0.0.1:8787/',
    'http://169.254.169.254/latest/meta-data',
    'http://10.0.0.5/',
    'http://172.20.1.1/',
    'http://192.168.1.1/',
    'http://100.64.0.1/',
    'http://2130706433/', // decimal form of 127.0.0.1
    'http://0x7f.0.0.1/',
    'http://[::1]/',
    'http://[fd00::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://service.internal/',
    'http://intranet/',
    'https://user:pass@school.example/',
  ];
  for (const url of blocked) {
    assert.equal(isDisallowedCrawlHost(new URL(url)), true, `${url} should be blocked`);
  }
  for (const url of ['https://school.example/staff', 'http://93.184.216.34/', 'https://[2606:4700::1111]/']) {
    assert.equal(isDisallowedCrawlHost(new URL(url)), false, `${url} should be allowed`);
  }
});

test('handleScraperCrawlTrigger rejects internal URLs before contacting the crawler', async () => {
  const res = await handleScraperCrawlTrigger(
    { url: 'http://169.254.169.254/latest/meta-data' },
    { CRAWL_API_URL: 'http://127.0.0.1:8787' },
  );
  assert.equal(res.status, 400);
});

test('escapeLikePattern escapes wildcards and the escape character', () => {
  assert.equal(escapeLikePattern('100%_done\\'), '100\\%\\_done\\\\');
  assert.equal(escapeLikePattern('plain'), 'plain');
});

test('handleLeadsList searches literally: % and _ in the term are escaped', async () => {
  const seen: unknown[][] = [];
  const db: SqlExecutor = {
    async query(_text, params) {
      seen.push(params ?? []);
      return [];
    },
  };
  await handleLeadsList({ search: '50%_off' }, {}, db);
  assert.ok(seen.some((p) => p.includes('%50\\%\\_off%')));
});
