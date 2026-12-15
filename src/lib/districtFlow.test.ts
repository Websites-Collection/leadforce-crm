import test from 'node:test';
import assert from 'node:assert/strict';
import { evidenceIssue, disposition, reviewSteps } from './districtFlow.ts';
import catalog from './districtCatalog.json' with { type: 'json' };
test('catalog reconciles to workbook', () => {
  assert.equal(catalog.states.length, 51);
  assert.equal(
    catalog.states.reduce((n, s) => n + s.total, 0),
    5250,
  );
  for (const s of catalog.states) {
    assert.equal(s.total, s.confirmed + s.pending);
    assert.equal(
      s.confirmed,
      catalog.ids.filter((d) => d.state === s.state).length,
    );
  }
  assert.equal(catalog.queries.length, 20);
  assert.equal(catalog.queries.filter((q) => q.status === 'Draft').length, 4);
});
test('direct evidence and ordered dates', () => {
  const url = 'https://example.org/news/1',
    d = '2026-12-14';
  assert.equal(evidenceIssue(url, d, d, d), '');
  for (const source of ['https://example.org', 'javascript:alert(1)', ''])
    assert.ok(evidenceIssue(source, d, d, d));
  for (const day of ['', '2026-02-30', '2026-12-16'])
    assert.ok(evidenceIssue(url, day, d, d));
  assert.ok(evidenceIssue(url, d, '2026-12-15', d));
});
test('block stops, uncertain responses, unknown addresses and duplicates', () => {
  for (const event of [
    'Reply',
    'Booking',
    'Bounce',
    'Opt-out',
    'Complaint',
    'Uncertain delivery',
    'No response after day 5',
    'unknown',
  ])
    assert.notEqual(disposition(event, true, false), 'Review');
  assert.equal(
    disposition('Opt-out', false, true),
    'Suppress across campaigns',
  );
  assert.notEqual(disposition('New', false, false), 'Review');
  assert.notEqual(disposition('New', true, true), 'Review');
  assert.equal(disposition('New', true, false), 'Review');
});
test('five days of manual tasks without outbound steps', () => {
  const steps = reviewSteps();
  assert.equal(steps.filter((s) => s.kind === 'Task').length, 5);
  assert.equal(steps.filter((s) => s.kind === 'Email').length, 0);
  assert.equal(
    steps.reduce((n, s) => n + s.delayDays, 0),
    4,
  );
});
