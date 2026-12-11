import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateDistricts, computeDashboardCounts } from './crmMetrics';

test('aggregateDistricts returns empty array when no records exist', () => {
  assert.deepEqual(aggregateDistricts([], [], []), []);
});

test('aggregateDistricts aggregates signals, contacts, and pipeline by district', () => {
  const result = aggregateDistricts(
    [{ district: 'North America Enterprise' }, { district: 'EMEA Mid-Market' }],
    [
      { district: 'North America Enterprise' },
      { district: 'North America Enterprise' },
      { district: 'EMEA Mid-Market' },
    ],
    [
      { district: 'North America Enterprise', dealValue: 64000 },
      { district: 'North America Enterprise', dealValue: 78000 },
      { district: 'EMEA Mid-Market', dealValue: 52000 },
    ],
  );

  assert.equal(result.length, 2);
  const na = result.find((d) => d.name === 'North America Enterprise');
  const emea = result.find((d) => d.name === 'EMEA Mid-Market');
  assert.deepEqual(na, {
    name: 'North America Enterprise',
    signalCount: 2,
    contactCount: 2,
    pipeline: 142000,
  });
  assert.deepEqual(emea, {
    name: 'EMEA Mid-Market',
    signalCount: 1,
    contactCount: 1,
    pipeline: 52000,
  });
});

test('computeDashboardCounts calculates active signals, qualified leads, and bookings', () => {
  const counts = computeDashboardCounts(
    [{ status: 'New' }, { status: 'Reviewed' }, { status: 'Converted' }],
    [
      { stage: 'Signal Detected', verified: false },
      { stage: 'Qualified', verified: true },
      { stage: 'Booked', verified: true },
    ],
    [{ status: 'Confirmed' }, { status: 'Cancelled' }],
  );

  assert.deepEqual(counts, {
    activeSignalsCount: 2,
    qualifiedLeadsCount: 2,
    bookingsCount: 1,
    verifiedLeadsCount: 2,
    newSignalsCount: 1,
  });
});
