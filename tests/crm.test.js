import test from 'node:test'
import assert from 'node:assert/strict'
import {
  empty,
  save,
  remove,
  backupValid,
  restoreWorkspace,
  parseImport,
  applyImport,
  gate,
} from '../src/model.js'
import { sample } from '../src/sample.js'
import worker, { workspace } from '../worker/index.js'

function setup() {
  let db = save(empty(), { name: 'West', kind: 'Clients' })
  const client = db.records[0].id
  db = save(db, {
    kind: 'Contacts',
    client,
    stage: 'Qualified',
    verified: 'Verified',
    name: 'Jo',
    email: 'JO@example.org',
  })
  const person = db.records[0]
  const draft = {
    kind: 'Approvals',
    name: 'Workshop',
    body: 'Invite',
    status: 'Approved',
    client,
    contact: person.id,
  }
  return { db, client, person, draft }
}
test('sample records are separate, valid and have unique emails', () => {
  const db = sample()
  assert.ok(backupValid(db))
  assert.equal(empty().records.length, 0)
  assert.ok(
    db.records.filter((r) => r.kind === 'Approvals').every((r) => !gate(db, r)),
  )
})
test('client boundaries, deletion of referenced clients and duplicate checks', () => {
  const { db, person, draft } = setup()
  assert.throws(
    () => save(db, { ...person, id: '', email: ' jo@example.org ' }),
    /already/,
  )
  assert.throws(() => save(db, { ...draft, client: 'other' }), /client/)
  assert.throws(() => remove(db, db.records[1]), /links/)
})
test('editing an address requires verification and fresh approval', () => {
  const { db, draft, person } = setup()
  const next = save(save(db, draft), { ...person, email: 'new@example.org' })
  assert.equal(next.records[0].status, 'Pending')
  assert.match(gate(next, draft), /Verify/)
})
for (const status of ['Reply', 'Bounce', 'Opt-out', 'Confirmed']) {
  test(status + ' stops an approved draft', () => {
    const { db, draft, client, person } = setup()
    const next = save(save(db, draft), {
      kind: status === 'Confirmed' ? 'Appointments' : 'Inbox',
      name: 'Log',
      status,
      client,
      contact: person.id,
    })
    assert.equal(next.records[1].status, 'Pending')
    assert.throws(() => save(next, draft))
    if (status === 'Opt-out' || status === 'Bounce')
      assert.ok(next.blocked.includes(person.email))
  })
}
test('CSV handles quotes, duplicates and invalid rows', () => {
  const { db, client } = setup()
  const result = parseImport(
    db,
    'name,email\n"Mary, Sue",sue@example.org\nOther,SUE@example.org\nInvalid,bad\nJo,jo@example.org',
    client,
  )
  assert.equal(result.list[0].name, 'Mary, Sue')
  assert.equal(result.list.length, 1)
  assert.equal(result.invalid, 1)
  assert.equal(result.duplicates, 2)
  assert.ok(backupValid(applyImport(db, result, client)))
})
test('lead workflow imports preserve unsubscribes on existing contacts', () => {
  const { db, client, draft } = setup()
  const result = parseImport(
    db,
    JSON.stringify({
      leads: [
        { email: 'JO@example.org', status: 'unsubscribed' },
        { email: 'me@example.org', status: 'replied' },
      ],
    }),
    client,
  )
  const next = applyImport(save(db, draft), result, client)
  assert.ok(gate(next, draft))
  assert.equal(next.records[0].stop, 'Reply')
  assert.equal(next.records[1].status, 'Pending')
})
test('proposals never become effective implicitly', () => {
  const r = save(empty(), {
    kind: 'Retirement signals',
    name: 'Board',
    status: 'Proposal',
    effective: '2026-01-01',
    publication: '2025-10-01',
    discovery: '2025-10-20',
  }).records[0]
  assert.equal(r.effective, '')
  assert.notEqual(r.publication, r.discovery)
})
test('worker refuses unauthenticated and cross-origin writes before database access', async () => {
  const request = new Request('https://crm.example.org/api/workspace', {
    method: 'PUT',
    headers: { origin: 'https://elsewhere.example.org' },
  })
  assert.equal((await worker.fetch(request, {})).status, 403)
  assert.equal((await workspace(request, null, 'owner')).status, 403)
})

test('old backups cannot revive approvals for opted-out addresses', () => {
  const { db, draft, person } = setup()
  const backup = save(db, draft)
  const current = save(backup, { ...person, stop: 'Opt-out' })
  const restored = restoreWorkspace(current, backup)
  assert.equal(restored.records[0].status, 'Pending')
  assert.equal(restored.records[1].stop, 'Suppressed')
  assert.ok(gate(restored, draft))
  assert.ok(backupValid(restored))
  assert.deepEqual(restored.blocked, [person.email])
  assert.equal(backup.records[0].status, 'Approved')
})

test('manual suppression survives deletion and reimport for another client', () => {
  const { db, person } = setup()
  const suppressed = save(db, { ...person, stop: 'Suppressed' })
  const next = remove(suppressed, person)
  assert.deepEqual(next.blocked, [person.email])
  const result = parseImport(next, 'email\nJO@example.org', 'other')
  assert.equal(result.duplicates, 1)
  assert.equal(result.list.length, 0)
})

test('email-only CSV accepts one column while malformed rows still fail', () => {
  const result = parseImport(
    empty(),
    'email\r\none@example.org\r\ntwo@example.org\r\n',
    '',
  )
  assert.deepEqual(
    result.list.map((r) => r.name),
    ['one@example.org', 'two@example.org'],
  )
  assert.throws(
    () => parseImport(empty(), 'email\na@example.org,extra', ''),
    /CSV error/,
  )
  assert.throws(() => parseImport(empty(), 'email\n"broken', ''), /CSV error/)
})
