import Papa from 'papaparse'

export const stages = [
  'New',
  'Contacted',
  'Qualified',
  'Meeting',
  'Won',
  'Closed',
]
export const kinds = [
  'Contacts',
  'Clients',
  'Organizations',
  'Retirement signals',
  'Daily tasks',
  'Approvals',
  'Appointments',
  'Campaigns',
  'Sequences',
  'Inbox',
  'Landing pages',
  'Billing',
  'Agents',
]
export function day(offset = 0) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export const id = () => crypto.randomUUID()
export const norm = (v) => v?.trim().toLowerCase() || ''
export const empty = () => ({ records: [], history: [], blocked: [] })
export const validEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
export function backupValid(db) {
  if (!Array.isArray(db?.records)) return false
  const ids = new Map(db.records.map((x) => [x?.id, x]))
  const seen = new Set()
  for (const r of db.records) {
    if (!r || typeof r.name !== 'string') return false
    if (r.kind === 'Daily tasks' && (!r.date || !r.time)) return false
    if (
      r.kind === 'Retirement signals' &&
      r.status === 'Proposal' &&
      r.effective
    )
      return false
    if (r.client && ids.get(r.client)?.kind !== 'Clients') return false
    for (const [key, kind] of Object.entries({
      contact: 'Contacts',
      organization: 'Organizations',
      campaign: 'Campaigns',
      signal: 'Retirement signals',
    })) {
      if (!r[key]) continue
      const parent = ids.get(r[key])
      if (parent?.kind !== kind || (parent.client || '') !== (r.client || ''))
        return false
    }
    if (r.kind === 'Contacts' && r.email) {
      if (typeof r.email !== 'string' || !validEmail(norm(r.email)) || seen.has(norm(r.email))) return false
      seen.add(norm(r.email))
    }
  }

  return (
    Array.isArray(db?.records) &&
    Array.isArray(db.history) &&
    Array.isArray(db.blocked) &&
    db.blocked.every((x) => typeof x === 'string') &&
    db.history.every(
      (x) => x && typeof x.time === 'string' && typeof x.text === 'string',
    ) &&
    db.records.every(
      (r) =>
        r &&
        kinds.includes(r.kind) &&
        typeof r.id === 'string' &&
        r.id &&
        r.name?.trim() &&
        Object.values(r).every((x) => typeof x === 'string') &&
        (!r.url || /^https?:\/\//i.test(r.url)),
    ) &&
    new Set(db.records.map((r) => r.id)).size === db.records.length
  )
}
export function gate(db, request) {
  const c = db.records.find(
    (r) => r.id === request.contact && r.kind === 'Contacts',
  )
  if (!c) return 'Select a contact'
  if (db.blocked.includes(norm(c.email)) || c.stop)
    return c.stop || 'Suppressed address'
  if (
    db.records.some(
      (x) =>
        x.contact === c.id &&
        ((x.kind === 'Appointments' && x.status === 'Confirmed') ||
          (x.kind === 'Inbox' &&
            ['Reply', 'Bounce', 'Opt-out'].includes(x.status))),
    )
  )
    return 'Stopped by a recorded interaction or booking'
  if (!validEmail(c.email) || c.verified !== 'Verified')
    return 'Verify the contact email first'
  if (!['Qualified', 'Contacted'].includes(c.stage))
    return 'Review the pipeline stage first'
  if (!c.client || c.client !== request.client)
    return 'Client assignment required'
  if (!request.body?.trim()) return 'Write a message first'
  return ''
}
export function save(db, item, action = 'Saved') {
  let records = [...db.records],
    blocked = [...db.blocked]
  const r = { ...item }
  const old = records.find((x) => x.id === r.id)
  if (!r.name?.trim()) throw Error('Enter a name or title.')
  if (r.url && !/^https?:\/\//i.test(r.url))
    throw Error('Use an http or https URL.')
  if (r.kind === 'Retirement signals' && r.status === 'Proposal')
    r.effective = ''
  if (r.kind === 'Contacts') {
    r.email = norm(r.email)
    if (r.email && !validEmail(r.email)) throw Error('Check the email address.')
    if (
      r.email &&
      records.some(
        (x) =>
          x.kind === 'Contacts' && x.id !== r.id && norm(x.email) === r.email,
      )
    )
      throw Error('This email is already in Contacts.')
    if (old && old.email !== r.email) r.verified = 'Pending'
    if (r.stage === 'Meeting' && !r.stop) r.stop = 'Booking'
    if (r.verified === 'Invalid' && !r.stop) r.stop = 'Bounce'
    if (
      r.email &&
      ['Opt-out', 'Bounce', 'Suppressed'].includes(r.stop) &&
      !blocked.includes(r.email)
    )
      blocked.push(r.email)
    if (blocked.includes(r.email) && !['Opt-out', 'Bounce'].includes(r.stop))
      r.stop = 'Suppressed'
    if (
      old &&
      old.client !== r.client &&
      records.some((x) => x.contact === r.id)
    )
      throw Error(
        'This contact has linked records. Remove those links before changing client.',
      )
    records = records.map((x) =>
      x.kind === 'Approvals' && x.contact === r.id && x.status === 'Approved'
        ? { ...x, status: 'Pending' }
        : x,
    )
  }
  if (r.contact) {
    const c = records.find((x) => x.kind === 'Contacts' && x.id === r.contact)
    if (!c || c.client !== r.client)
      throw Error('Select a contact from this client.')
    if (
      (r.kind === 'Appointments' && r.status === 'Confirmed') ||
      (r.kind === 'Inbox' && r.status !== 'Note')
    ) {
      const booking = r.kind === 'Appointments'
      const changed = save(
        { ...db, records, blocked },
        {
          ...c,
          stage: booking ? 'Meeting' : c.stage,
          stop: ['Bounce', 'Opt-out', 'Suppressed'].includes(c.stop)
            ? c.stop
            : booking
              ? 'Booking'
              : r.status,
        },
      )
      records = changed.records
      blocked = changed.blocked
    }
  }
  for (const key of ['organization', 'campaign', 'signal']) {
    if (
      r[key] &&
      !records.some((x) => x.id === r[key] && x.client === r.client)
    )
      throw Error('Choose a linked record from the same client.')
  }
  if (
    old &&
    old.client !== r.client &&
    records.some((x) => [x.organization, x.signal, x.campaign].includes(r.id))
  )
    throw Error('Remove linked records before changing client.')
  if (r.kind === 'Approvals' && r.status === 'Approved') {
    const reason = gate({ ...db, records, blocked }, r)
    if (reason) throw Error(reason)
  }
  if (!old) {
    r.id = id()
    r.created = day()
    records.unshift(r)
  } else records = records.map((x) => (x.id === r.id ? r : x))
  return log(
    { records, blocked, history: db.history },
    action + ' · ' + r.kind + ' · ' + r.name,
    r.client,
  )
}
export function remove(db, r) {
  if (
    db.records.some((x) =>
      [x.client, x.contact, x.organization, x.signal, x.campaign].includes(
        r.id,
      ),
    )
  )
    throw Error('Remove links to this record first.')
  return log(
    { ...db, records: db.records.filter((x) => x.id !== r.id) },
    'Deleted · ' + r.name,
    r.client,
  )
}
export function log(db, text, client = '') {
  return {
    ...db,
    history: [
      { time: new Date().toISOString(), text, client },
      ...db.history,
    ].slice(0, 500),
  }
}
export function csvImport(db, text, client) {
  const result = Papa.parse(text, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => norm(h).replace(/[_ -]/g, ''),
  })
  const emailOnly =
    result.meta.fields.length === 1 && result.meta.fields[0] === 'email'
  if (
    result.errors.some(
      (e) => !(emailOnly && e.code === 'UndetectableDelimiter'),
    )
  )
    throw Error('CSV error. Check row lengths and quotation marks.')
  if (
    !result.meta.fields.some((k) =>
      ['name', 'fullname', 'firstname', 'email'].includes(k),
    )
  )
    throw Error('Include a name or email column.')
  const seen = new Set(
    db.records.filter((x) => x.email).map((x) => norm(x.email)),
  )
  const list = [],
    blocked = new Set(),
    stops = new Map()
  for (const row of result.data) {
    const email = norm(row.email)
    if (!validEmail(email)) continue
    const state = norm(row.stop || row.status)
    if (
      ['unsubscribed', 'bounce', 'opt-out', 'bounced', 'suppressed'].includes(
        state,
      ) ||
      norm(row.emailstatus) === 'invalid'
    ) {
      blocked.add(email)
      stops.set(email, 'Suppressed')
    } else if (
      ['reply', 'replied', 'booked', 'booking', 'converted'].includes(state)
    ) {
      stops.set(email, state.startsWith('rep') ? 'Reply' : 'Booking')
    }
  }
  let duplicates = 0,
    invalid = 0
  for (const row of result.data) {
    const email = norm(row.email)
    const name = (
      row.name ||
      row.fullname ||
      [row.firstname, row.lastname].filter(Boolean).join(' ') ||
      email
    ).trim()
    if (!name || !validEmail(email)) {
      invalid++
      continue
    }
    if (seen.has(email) || db.blocked.includes(email)) {
      duplicates++
      continue
    }
    seen.add(email)
    list.push({
      kind: 'Contacts',
      created: day(),
      id: id(),
      client,
      name,
      email,
      stop: blocked.has(email) ? 'Suppressed' : stops.get(email) || '',
      role: row.role || row.title || '',
      phone: row.phone || '',
      notes: row.notes || '',
      stage: stages.includes(row.stage) ? row.stage : 'New',
      verified: 'Pending',
      company: row.organization || row.company || row.district || '',
    })
  }
  return { list, duplicates, invalid, blocked, stops }
}

// Read exports from the lead generation Worker without connecting to a live account.
export function parseImport(db, text, client) {
  if (!/^[\s]*[\[{]/.test(text)) return csvImport(db, text, client)
  const parsed = JSON.parse(text)
  const rows = Array.isArray(parsed) ? parsed : parsed?.leads
  if (!Array.isArray(rows) || !rows.length)
    throw Error('Choose a non-empty list of leads.')
  return csvImport(
    db,
    Papa.unparse(
      rows.map((r) => ({
        name:
          r.fullName ||
          r.full_name ||
          [r.firstName, r.lastName].filter(Boolean).join(' '),
        email: r.email,
        phone: r.phone,
        title: r.title,
        company: r.company || r.companyName,
        status: r.status,
        emailstatus: r.emailStatus || r.email_status,
      })),
    ),
    client,
  )
}
function reconcileStops(db, additional, stops = new Map()) {
  const blocked = new Set(
    [...db.blocked, ...additional].map(norm).filter(Boolean),
  )
  for (const r of db.records) {
    if (
      r.kind === 'Contacts' &&
      r.email &&
      ['Opt-out', 'Bounce', 'Suppressed'].includes(r.stop)
    )
      blocked.add(norm(r.email))
  }
  const stopped = new Set()
  const updated = db.records.map((r) => {
    if (r.kind !== 'Contacts' || !r.email) return r
    const stop = blocked.has(norm(r.email))
      ? ['Opt-out', 'Bounce'].includes(r.stop)
        ? r.stop
        : 'Suppressed'
      : stops.get(norm(r.email))
    if (!stop) return r
    stopped.add(r.id)
    return { ...r, stop }
  })
  const records = updated.map((r) =>
    r.kind === 'Approvals' && stopped.has(r.contact) && r.status === 'Approved'
      ? { ...r, status: 'Pending' }
      : r,
  )
  return { ...db, records, blocked: [...blocked] }
}
export function restoreWorkspace(current, backup) {
  return reconcileStops(backup, current.blocked)
}
export function applyImport(db, result, client) {
  return log(
    reconcileStops(
      { ...db, records: [...result.list, ...db.records] },
      result.blocked,
      result.stops,
    ),
    'Imported ' +
      result.list.length +
      ' contacts · ' +
      result.stops.size +
      ' stop signals',
    client,
  )
}
