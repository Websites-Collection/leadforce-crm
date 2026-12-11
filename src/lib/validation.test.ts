import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampNonNegativeNumber,
  clampPercentage,
  clampText,
  formatCurrency,
  sanitizeSlug,
} from './validation';

test('clampText trims, enforces max length, and falls back on blank', () => {
  assert.equal(clampText('  LeadForce  ', 20), 'LeadForce');
  assert.equal(clampText('   ', 20, 'Fallback'), 'Fallback');
  assert.equal(clampText('abcdefghij', 4), 'abcd');
});

test('clampNonNegativeNumber guards negative and NaN values', () => {
  assert.equal(clampNonNegativeNumber(123.456, 0), 123.46);
  assert.equal(clampNonNegativeNumber(-50, 10), 10);
  assert.equal(clampNonNegativeNumber('not-a-number', 5), 5);
});

test('clampPercentage clamps between 0 and 100', () => {
  assert.equal(clampPercentage(142, 50), 100);
  assert.equal(clampPercentage(-5, 50), 0);
  assert.equal(clampPercentage(87.34, 50), 87.3);
});

test('sanitizeSlug normalizes invalid characters', () => {
  assert.equal(sanitizeSlug('/northstar/soc2-brief'), '/northstar/soc2-brief');
  assert.equal(sanitizeSlug('/bad slug!'), '/bad-slug-');
});

test('formatCurrency formats USD without decimals', () => {
  assert.equal(formatCurrency(284000), '$284,000');
});
