import test from 'node:test';
import assert from 'node:assert/strict';
import {
  handleLeadsIngest,
  handleLeadsList,
  handleScraperCrawlTrigger,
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
      if (/SELECT id FROM leads/i.test(text)) {
        return [];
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
