import React, { useState } from 'react'
import { Trash2, X, Plus, ShieldCheck } from 'lucide-react'
import { day, gate, stages, parseImport, applyImport } from './model'
import { Badge } from './views'

const status = (options) => ['status', 'Status', options]
const contact = ['contact', 'Contact', 'Contacts'],
  org = ['organization', 'Organization', 'Organizations'],
  date = ['date', 'Date', 'date'],
  time = ['time', 'Time', 'time'],
  body = ['body', 'Message', 'textarea'],
  source = ['url', 'Source URL', 'url'],
  campaign = ['campaign', 'Campaign', 'Campaigns']
export const schema = {
  Contacts: [
    'contact',
    'Full name',
    ['email', 'Email', 'email'],
    ['phone', 'Phone', 'tel'],
    ['role', 'Job title'],
    org,
    ['stage', 'Stage', stages],
    ['verified', 'Email verification', ['Pending', 'Verified', 'Invalid']],
    [
      'stop',
      'Stop outreach',
      ['', 'Opt-out', 'Bounce', 'Reply', 'Booking', 'Suppressed'],
    ],
    ['signal', 'Research signal', 'Retirement signals'],
  ],
  Clients: [
    'client',
    'Client name',
    ['territory', 'Territory'],
    ['audience', 'Target audience'],
  ],
  Organizations: [
    'organization',
    'Organization name',
    ['state', 'State or region'],
    ['url', 'Website', 'url'],
    ['district', 'District research', 'textarea'],
  ],
  'Retirement signals': [
    'signal',
    'Signal title',
    org,
    status(['Pending', 'Proposal', 'Verified', 'Rejected']),
    source,
    ['publication', 'Published', 'date'],
    ['discovery', 'Discovered', 'date'],
    ['effective', 'Effective date', 'date'],
  ],
  'Daily tasks': [
    'task',
    'Task name',
    date,
    time,
    ['priority', 'Priority', ['Medium', 'High', 'Low']],
    status(['Open', 'Done']),
    contact,
  ],
  Approvals: ['draft', 'Subject', contact, campaign, body],
  Appointments: [
    'appointment',
    'Appointment name',
    contact,
    status(['Scheduled', 'Confirmed', 'Cancelled', 'Completed']),
    date,
    time,
  ],
  Campaigns: [
    'campaign',
    'Campaign name',
    status(['Draft', 'In review', 'Paused', 'Archived']),
    ['goal', 'Audience and goal', 'textarea'],
    [
      'template',
      'Message template · use {first} and {organization}',
      'textarea',
    ],
  ],
  Sequences: [
    'sequence',
    'Sequence name',
    campaign,
    ['body', 'Steps and timing', 'textarea'],
  ],
  Inbox: [
    'interaction',
    'Subject',
    contact,
    status(['Note', 'Reply', 'Opt-out', 'Bounce']),
    body,
  ],
  'Landing pages': [
    'page',
    'Page name',
    ['url', 'Page URL', 'url'],
    status(['Draft', 'Published', 'Archived']),
    ['body', 'Page copy', 'textarea'],
  ],
  Billing: [
    'invoice',
    'Invoice reference',
    ['amount', 'Amount (USD)', 'number'],
    ['due', 'Due date', 'date'],
    status(['Unpaid', 'Paid', 'Overdue']),
  ],
  Agents: [
    'run',
    'Agent name',
    date,
    status(['Planned', 'Running', 'Completed', 'Failed']),
    ['body', 'Run details', 'textarea'],
  ],
}
export function Dialog({ title, close, children }) {
  const ref = React.useRef()
  React.useEffect(() => {
    ref.current.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div>
        <div className="between dialoghead">
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Form({ item, db, close, change, del, edit, client }) {
  const kind = item.kind
  const [label, title, ...fields] = schema[kind]
  const [r, set] = useState(() => ({
    ...(kind === 'Clients' ? {} : { client }),
    ...Object.fromEntries(
      fields.map(([k, , t]) => [
        k,
        Array.isArray(t)
          ? t[0]
          : ['date', 'discovery'].includes(k)
            ? day()
            : k === 'time'
              ? '09:00'
              : '',
      ]),
    ),
    ...item,
  }))
  const [confirm, ask] = useState(false)
  const draft = kind === 'Approvals',
    person = kind === 'Contacts',
    signal = kind === 'Retirement signals'
  const reason = draft && gate(db, r)
  const dirty = Object.keys(r).some((k) => (r[k] || '') !== (item[k] || ''))
  function input([k, name, t = 'text']) {
    const setValue = (e) => {
      const v = e.target.value
      const patch = { [k]: v }
      if (k === 'client')
        for (const key of ['contact', 'organization', 'signal', 'campaign'])
          if (key in r) patch[key] = ''
      if (k === 'email' && item.id && v !== item.email)
        patch.verified = 'Pending'
      if (k === 'status' && signal && v === 'Proposal') patch.effective = ''
      if (k === 'campaign' && v && draft && !r.body) {
        const template = db.records.find((x) => x.id === v)?.template
        const target = db.records.find((x) => x.id === r.contact)
        if (template && target)
          patch.body = template
            .replaceAll('{first}', () => target.name.split(' ')[0])
            .replaceAll(
              '{organization}',
              () =>
                db.records.find((x) => x.id === target.organization)?.name ||
                target.company ||
                'your organization',
            )
      }
      if (k === 'organization' && v) patch.company = ''
      set({ ...r, ...patch })
    }
    const linked = [
      'Contacts',
      'Clients',
      'Organizations',
      'Campaigns',
      'Retirement signals',
    ].includes(t)
    const required =
      ['name', 'date', 'time', 'amount'].includes(k) ||
      (signal && ['url', 'publication', 'discovery'].includes(k)) ||
      (draft && ['contact', 'client', 'body'].includes(k))
    const props = {
      required,
      value: r[k] || '',
      onChange: setValue,
      name: k,
      disabled: k === 'effective' && r.status === 'Proposal',
    }
    return (
      <label key={k} className={t === 'textarea' || k === 'name' ? 'wide' : ''}>
        {name}
        {required ? ' *' : ''}
        {linked ? (
          <select {...props}>
            <option value="">Select {name.toLowerCase()}</option>
            {db.records
              .filter(
                (x) =>
                  x.kind === t &&
                  (t === 'Clients' || (x.client || '') === (r.client || '')),
              )
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
        ) : Array.isArray(t) ? (
          <select {...props}>
            {t.map((x) => (
              <option key={x} value={x}>
                {x || 'No stop recorded'}
              </option>
            ))}
          </select>
        ) : t === 'textarea' ? (
          <textarea {...props} rows={k === 'notes' ? 2 : 5} />
        ) : (
          <input
            {...props}
            type={t}
            autoFocus={k === 'name'}
            min={t === 'number' ? 0 : undefined}
            step={t === 'number' ? '.01' : undefined}
          />
        )}
      </label>
    )
  }
  function submit(e) {
    e.preventDefault()
    change(draft ? { ...r, status: 'Pending' } : r, 'Saved')
  }
  return (
    <Dialog title={(item.id ? 'Edit ' : 'Add ') + label} close={close}>
      {person && item.id && !dirty && (
        <div className="row actions">
          {['Daily tasks', 'Appointments', 'Approvals', 'Inbox'].map((x) => (
            <button
              className="outline"
              key={x}
              onClick={() =>
                edit({ kind: x, client: item.client, contact: item.id })
              }
            >
              <Plus size={13} />
              {schema[x][0]}
            </button>
          ))}
        </div>
      )}
      {person &&
        item.id &&
        !dirty &&
        db.records
          .filter((x) => x.contact === r.id)
          .map((x) => (
            <button className="choice" key={x.id} onClick={() => edit(x)}>
              {x.kind} · {x.name}
              <Badge text={x.status} />
            </button>
          ))}
      {signal && (
        <p>
          Record institutional evidence only. A proposal does not establish
          personal retirement intent.
        </p>
      )}
      {draft && (
        <p>
          <Badge text={item.status || 'Pending'} />{' '}
          {reason || 'Ready for owner review.'} Approval saves the decision
          only. No email is sent.
        </p>
      )}
      {draft && import.meta.env.VITE_STORAGE === 'cloud' && (
        <AiDraft
          onInsert={(text) =>
            set((prev) => ({
              ...prev,
              body: [prev.body, text].filter(Boolean).join('\n\n'),
            }))
          }
        />
      )}
      <form onSubmit={submit}>
        <div className="fields">
          {input(['name', title])}
          {kind !== 'Clients' && input(['client', 'Client', 'Clients'])}
          {fields.map(input)}
          {person &&
            r.company &&
            !r.organization &&
            input(['company', 'Imported organization'])}
          {input(['notes', 'Notes', 'textarea'])}
        </div>
        {person && (
          <p>
            Mark verified only after checking the address. Opt-outs and bounces
            stay blocked across clients.
          </p>
        )}
        {draft && item.id && !dirty && (
          <div className="row actions">
            <button
              type="button"
              onClick={() => change({ ...r, status: 'Approved' }, 'Approved')}
              value="Approved"
              className="primary"
              disabled={!!reason}
            >
              <ShieldCheck />
              Approve
            </button>
            <button
              type="button"
              onClick={() => change({ ...r, status: 'Rejected' }, 'Rejected')}
              className="outline"
              value="Rejected"
            >
              Reject
            </button>
          </div>
        )}
        <footer>
          {item.id && (
            <button
              type="button"
              className="danger"
              onClick={() => (confirm ? del(item) : ask(true))}
            >
              <Trash2 size={15} />
              {confirm ? 'Confirm delete' : 'Delete'}
            </button>
          )}
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary" value="">
            {draft ? 'Save for review' : 'Save ' + label}
          </button>
        </footer>
      </form>
    </Dialog>
  )
}

export function Import({ db, client, commit, close }) {
  const [data, set] = useState(''),
    [error, fail] = useState(''),
    [scope, assign] = useState(client)
  let result, issue
  try {
    if (data) result = parseImport(db, data, scope)
  } catch (e) {
    issue = e.message
  }
  return (
    <Dialog title="Import contacts" close={close}>
      <p>
        Upload a lead workflow JSON export or a CSV with name and email columns.
        Optional columns include role, organization, phone, stage and notes. New
        addresses start pending verification.
      </p>
      <label>
        Assign to client
        <select value={scope} onChange={(e) => assign(e.target.value)}>
          <option value="">Unassigned</option>
          {db.records
            .filter((x) => x.kind === 'Clients')
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </select>
      </label>
      <label>
        CSV or JSON file
        <input
          type="file"
          accept=".csv,text/csv,.json,application/json"
          onChange={async (e) => {
            set('')
            fail('')
            const f = e.target.files[0]
            if (!f) return
            try {
              if (f.size > 1500000) throw Error()
              set(await f.text())
            } catch {
              fail('Choose a readable file under 1.5 MB.')
            }
          }}
        />
      </label>
      {result && (
        <p>
          {result.list.length} ready · {result.duplicates} duplicate or
          suppressed · {result.invalid} invalid · {result.stops.size} stop
          signals applied on import, including matching existing contacts
        </p>
      )}
      <p>{issue || error}</p>
      <footer>
        <button onClick={close}>Cancel</button>
        <button
          className="primary"
          disabled={!result?.list.length && !result?.stops.size}
          onClick={() =>
            commit(applyImport(db, result, scope), 'Contacts imported')
          }
        >
          Import contacts
        </button>
      </footer>
    </Dialog>
  )
}

function AiDraft({ onInsert }) {
  const [provider, setProvider] = useState('Ollama')
  const [prompt, setPrompt] = useState('')
  const [answer, setAnswer] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function generate() {
    setPending(true)
    setError('')
    setAnswer('')
    try {
      const response = await fetch(provider === 'Neon' ? '/api/neon-draft' : '/api/ollama', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      })
      const data = await response.json()
      if (response.ok) setAnswer(data.content)
      else setError(data.error || 'Check your sign-in and try again.')
    } catch {
      setError('Could not reach the drafting service. Check your sign-in.')
    } finally {
      setPending(false)
    }
  }

  return (
    <details>
      <summary>Draft with AI</summary>
      <label>Drafting service
        <select value={provider} disabled={pending} onChange={e => { setProvider(e.target.value); setError(''); setAnswer('') }}>
          <option>Ollama</option><option>Neon</option>
        </select>
      </label>
      <p>Only this prompt goes to {provider}. Leave personal details out.</p>
      <label>
        Draft prompt
        <textarea
          rows={3}
          maxLength={4000}
          value={prompt}
          disabled={pending}
          onChange={(e) => {
            setPrompt(e.target.value)
            setAnswer('')
          }}
        />
      </label>
      <button
        type="button"
        className="outline"
        disabled={pending || !prompt.trim()}
        onClick={generate}
      >
        {pending ? 'Generating…' : 'Generate draft'}
      </button>
      {error && <p role="alert">{error}</p>}
      {answer && (
        <>
          <label>
            {provider} reply
            <textarea readOnly rows={6} value={answer} />
          </label>
          <button
            type="button"
            className="outline"
            onClick={() => {
              onInsert(answer)
              setAnswer('')
            }}
          >
            Insert into message
          </button>
        </>
      )}
    </details>
  )
}
