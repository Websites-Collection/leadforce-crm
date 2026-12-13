import { day, id, empty, stages } from './model.js'
export function sample() {
  const db = empty()
  function add(kind, name, fields = {}, ago = 0) {
    const r = { kind, name, id: id(), created: day(-ago), ...fields }
    db.records.unshift(r)
    return r.id
  }
  const clients = ['Summit Advisory', 'Horizon Benefits'].map((name) =>
    add('Clients', name, { territory: 'California' }),
  )
  const orgs = [
    'Westlake Unified',
    'Oak Valley USD',
    'Riverbend ISD',
    'Pacific Heights USD',
    'Brookside Unified',
    'Cedar Grove USD',
  ].map((name, i) =>
    add('Organizations', name, { client: clients[i % 2], state: 'CA' }),
  )
  const first =
    'Olivia James Sofia Ethan Maya Caleb Lily Owen Amara Noah Isabella Aria Leo Grace Miles Naomi Elena Adrian Ava Jack Taylor Luis Julia Evan Jordan Anna Max Chloe Lucas Alex Nina Nora Theo Kate Sam Priya Sara Ryan Mia Daniel Emily Marcus'.split(
      ' ',
    )
  const last =
    'Chen Brooks Patel Harris Rivera Morgan Nguyen Bennett Davis Kim Thompson Mitchell Reed Parker Ellis Ortiz Martin Fischer Carter Torres Grant Brown Ahmed Taylor Myers'.split(
      ' ',
    )
  const contacts = []
  let n = 0
  ;[
    3, 5, 3, 6, 4, 5, 8, 6, 4, 7, 5, 6, 9, 7, 6, 8, 5, 10, 8, 6, 11, 7, 9, 12,
    8, 10, 14, 9, 12, 16,
  ].forEach((total, i) => {
    for (let j = 0; j < total; j++) {
      let name = first[n % first.length] + ' ' + last[n % last.length]
      const k = n % 6,
        client = clients[k % 2]
      const stage =
        j < [1, 3, 2, 4, 3, 1, 5, 3, 4, 6, 3, 5, 4, 7][i % 14]
          ? 'Qualified'
          : [
              'New',
              'New',
              'Contacted',
              'Meeting',
              'New',
              'Won',
              'Contacted',
              'Closed',
            ][n % 8]
      const contact = add(
        'Contacts',
        name,
        {
          stage,
          client,
          email: name.toLowerCase().replace(' ', '.') + '@example.org',
          role: [
            'Teacher',
            'Principal',
            'Counselor',
            'Administrator',
            'Director',
            'Superintendent',
          ][n % 6],
          organization: orgs[k],
          verified: 'Verified',
        },
        29 - i,
      )
      contacts.unshift({ client, contact, stage, name })
      n++
    }
  })
  const qualified = contacts.filter((c) => c.stage === stages[2])
  qualified
    .slice(0, 6)
    .forEach(({ client, contact, name }, i) =>
      add(
        'Approvals',
        'Benefits workshop invitation',
        {
          client,
          contact,
          body:
            'Hi ' +
            name.split(' ')[0] +
            ',\n\nWould you like the schedule for our upcoming educator benefits workshop?',
          status: 'Pending',
        },
        [0, 1, 1, 3, 4, 6][i],
      ),
    )
  ;[
    'Review new retirement signals',
    'Call ' + qualified[1].name,
    'Prepare district outreach list',
    'Confirm workshop bookings',
    'Review campaign drafts',
    'Update district contacts',
  ].forEach((name, i) =>
    add('Daily tasks', name, {
      date: day(i > 3 ? 1 : 0),
      time: ['09:00', '11:30', '14:00', '16:30', '09:00', '15:30'][i],
      priority: ['High', 'Medium', 'High', 'Low', 'Medium', 'Low'][i],
      status: i === 3 ? 'Done' : 'Open',
      client: clients[i % 2],
    }),
  )
  contacts
    .filter((c) => c.stage === 'Meeting')
    .slice(0, 8)
    .forEach(({ client, contact }, i) =>
      add(
        'Appointments',
        'Benefits consultation',
        { client, contact, status: 'Confirmed', date: day(i), time: '13:00' },
        [0, 0, 1, 2, 4, 4, 6, 8][i],
      ),
    )
  orgs.forEach((organization, i) =>
    add(
      'Retirement signals',
      [
        'Board agenda · benefits review',
        'District retirement workshop',
        'Annual benefits update',
      ][i % 3],
      {
        organization,
        client: clients[i % 2],
        publication: day(-7),
        discovery: day(-2),
        url: 'https://example.org/board',
        status: i % 2 ? 'Proposal' : 'Verified',
      },
      2,
    ),
  )
  add('Campaigns', 'Educator benefits workshop', {
    client: clients[0],
    status: 'Draft',
  })
  add('Sequences', 'Workshop follow-up', {
    client: clients[0],
    body: 'Day 1: Share the workshop schedule.\nDay 5: Offer a consultation.',
  })
  add('Inbox', 'Workshop availability', {
    client: clients[0],
    body: 'Can you share the next workshop dates?',
    status: 'Note',
  })
  return db
}
