import test from 'node:test';
import assert from 'node:assert/strict';
import {
  handleActivityCreate,
  handleLeadCreate,
  handleLeadUpdateStatus,
  type SqlExecutor,
} from '../shared/leadsIngest.ts';
import type { LeadforceApiEnv } from '../shared/leadforceApi.ts';

function createMockDb(): { db: SqlExecutor; queries: Array<{ text: string; params: unknown[] }> } {
  const queries: Array<{ text: string; params: unknown[] }> = [];
  const db: SqlExecutor = {
    async query(text: string, params: unknown[] = []) {
      queries.push({ text, params });
      if (text.includes('SELECT id::text AS id FROM leads')) {
        return [];
      }
      if (text.includes('INSERT INTO leads')) {
        return [{ id: 'lead-123' }];
      }
      if (text.includes('UPDATE leads SET status')) {
        return [{ id: 'lead-123' }];
      }
      if (text.includes('INSERT INTO leadforce_activities')) {
        return [{ id: 'act-456' }];
      }
      return [];
    },
  };
  return { db, queries };
}

const baseEnv: LeadforceApiEnv = {
  INGEST_API_KEY: 'test-ingest-key',
  NEON_DATABASE_URL: 'postgres://user:pass@localhost/db',
};

test('handleLeadCreate validates auth, email, and inserts lead + signal note', async () => {
  const { db, queries } = createMockDb();

  const unauth = await handleLeadCreate({ name: 'Jane Doe', email: 'jane@ceres.k12.ca.us' }, baseEnv, null, db);
  assert.equal(unauth.status, 401);

  const badEmail = await handleLeadCreate(
    { name: 'Jane Doe', email: 'not-an-email' },
    baseEnv,
    'Bearer test-ingest-key',
    db,
  );
  assert.equal(badEmail.status, 400);

  const ok = await handleLeadCreate(
    {
      name: 'Jane Doe',
      email: 'Jane@ceres.k12.ca.us',
      company: 'Ceres Unified School District',
      job_title: 'Director of Fiscal Services',
      state: 'CA',
      notes: 'Signal: CalSTRS Pension2 workshop',
    },
    baseEnv,
    'Bearer test-ingest-key',
    db,
  );
  assert.equal(ok.status, 200);
  const body = ok.body as { ok: boolean; crm_id: string; email: string };
  assert.equal(body.ok, true);
  assert.equal(body.crm_id, 'lead-123');
  assert.equal(body.email, 'jane@ceres.k12.ca.us');
  assert.equal(queries.length, 3);
});

test('handleLeadUpdateStatus updates status and logs note activity', async () => {
  const { db, queries } = createMockDb();

  const res = await handleLeadUpdateStatus(
    'lead-123',
    { status: 'Replied - Interested', note: 'Requested CalSTRS info' },
    baseEnv,
    'Bearer test-ingest-key',
    db,
  );
  assert.equal(res.status, 200);
  const body = res.body as { ok: boolean; updated: boolean; status: string };
  assert.equal(body.ok, true);
  assert.equal(body.updated, true);
  assert.equal(body.status, 'Replied - Interested');
  assert.equal(queries.length, 2);
});

test('handleActivityCreate logs activity without sending email', async () => {
  const { db } = createMockDb();

  const res = await handleActivityCreate(
    {
      lead_id: 'lead-123',
      type: 'email',
      subject: 'CalSTRS Pension2 Note',
      body: 'Educational outreach body',
      send: false,
    },
    baseEnv,
    'Bearer test-ingest-key',
    db,
  );
  assert.equal(res.status, 200);
  const body = res.body as { ok: boolean; id: string; sent: boolean };
  assert.equal(body.ok, true);
  assert.equal(body.id, 'act-456');
  assert.equal(body.sent, false);
});
