import test from 'node:test';
import assert from 'node:assert/strict';
import { checkMutationRequest } from '../shared/requestGuards';

const base = {
  method: 'POST',
  origin: null as string | null,
  host: 'crm.example.com',
  contentType: 'application/json',
  hasBody: true,
};

test('checkMutationRequest allows same-origin and origin-less JSON POSTs', () => {
  assert.equal(checkMutationRequest(base), null);
  assert.equal(checkMutationRequest({ ...base, origin: 'https://crm.example.com' }), null);
  assert.equal(checkMutationRequest({ ...base, contentType: 'application/json; charset=utf-8' }), null);
});

test('checkMutationRequest rejects cross-origin and opaque origins with 403', () => {
  assert.equal(checkMutationRequest({ ...base, origin: 'https://evil.example' })?.status, 403);
  assert.equal(checkMutationRequest({ ...base, origin: 'null' })?.status, 403);
  assert.equal(checkMutationRequest({ ...base, origin: 'https://crm.example.com.evil.example' })?.status, 403);
});

test('checkMutationRequest requires application/json when a body is present', () => {
  assert.equal(checkMutationRequest({ ...base, contentType: 'text/plain' })?.status, 415);
  assert.equal(checkMutationRequest({ ...base, contentType: 'application/x-www-form-urlencoded' })?.status, 415);
  assert.equal(checkMutationRequest({ ...base, contentType: null })?.status, 415);
  assert.equal(checkMutationRequest({ ...base, contentType: null, hasBody: false }), null);
});

test('checkMutationRequest ignores safe methods', () => {
  assert.equal(checkMutationRequest({ ...base, method: 'GET', origin: 'https://evil.example', contentType: null }), null);
});
