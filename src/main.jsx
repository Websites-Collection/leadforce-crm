import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  PanelLeft,
  ChevronRight,
  Search,
  Bell,
  Plus,
  Upload,
  Download,
  LayoutDashboard,
  ListChecks,
  ClipboardCheck,
  Users,
  Building2,
  BriefcaseBusiness,
  Columns3,
  Radio,
  BookOpen,
  Megaphone,
  Workflow,
  Inbox,
  PanelsTopLeft,
  CalendarDays,
  Bot,
  ChartNoAxesCombined,
  Receipt,
  Settings,
  Check,
  ChevronsUpDown,
  Layers,
  ArrowRight,
} from 'lucide-react'
import Papa from 'papaparse'
import './style.css'
import {
  day,
  empty,
  save,
  remove,
  backupValid,
  restoreWorkspace,
  stages,
} from './model'
import { sample } from './sample'
import { Overview, Table, Pipeline, Tasks, Badge, Avatar } from './views'
import { schema, Dialog, Form, Import } from './forms'

const groups = {
  'Command center': {
    Overview: LayoutDashboard,
    'Daily tasks': ListChecks,
    Approvals: ClipboardCheck,
  },
  CRM: {
    Contacts: Users,
    Pipeline: Columns3,
    Clients: BriefcaseBusiness,
    Organizations: Building2,
  },
  Intelligence: { 'Retirement signals': Radio, 'District Bible': BookOpen },
  Outreach: {
    Campaigns: Megaphone,
    Sequences: Workflow,
    Inbox,
    'Landing pages': PanelsTopLeft,
  },
  Operations: {
    Appointments: CalendarDays,
    Reports: ChartNoAxesCombined,
    Billing: Receipt,
    Agents: Bot,
  },
}
const subtitles = {
  Pipeline: 'Drag a contact or choose a stage to update the pipeline.',
  'District Bible':
    'District research, linked contacts and institutional signals.',
  Approvals: 'Review individual outreach drafts. Email delivery is off.',
  'Retirement signals':
    'Track published evidence separately from proposed changes.',
  Campaigns: 'Plan outreach and group drafts for review.',
  Sequences: 'Write reusable follow-up plans. Automatic sending is off.',
  Inbox: 'Log replies, notes, bounces and opt-outs manually.',
  Billing: 'Track invoices and payments manually.',
  Agents: 'Manual log of agent runs and outcomes.',
  'Landing pages': 'Organize draft copy and links to published pages.',
  Appointments: 'Confirming an appointment stops outreach for that contact.',
}
const cloud = import.meta.env.VITE_STORAGE === 'cloud'
const prefix = 'leadforce.v1.'
const names = { demo: 'Demo workspace', mine: 'My workspace' }
function download(name, text) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([text], {
      type: name.endsWith('csv') ? 'text/csv' : 'application/json',
    }),
  )
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
function App() {
  const [mode, switchMode] = useState(() => {
    try {
      return cloud || localStorage.getItem(prefix + 'mode') === 'mine'
        ? 'mine'
        : 'demo'
    } catch {
      return cloud ? 'mine' : 'demo'
    }
  })
  const [db, setDB] = useState(null),
    [problem, fail] = useState(''),
    [toast, tell] = useState(''),
    [busy, wait] = useState(false)
  const [page, setPage] = useState(() => location.hash === '#contacts' ? 'Contacts' : 'Overview'),
    [client, scope] = useState(''),
    [filter, filterBy] = useState(''),
    [query, search] = useState(''),
    [modal, show] = useState(null),
    [sidebar, toggle] = useState(false)
  const timer = useRef(),
    version = useRef(0),
    snapshot = useRef(),
    saving = useRef(false)
  const remote = cloud && mode === 'mine'
  const key = prefix + mode
  function notify(msg) {
    clearTimeout(timer.current)
    tell(msg)
    timer.current = setTimeout(() => tell(''), 3600)
  }
  useEffect(() => {
    let cancelled = false
    async function read() {
      let data
      if (remote) {
        const response = await fetch('/api/workspace')
        if (!response.ok)
          throw Error(
            'Private workspace unavailable. Check your sign-in and database connection.',
          )
        const result = await response.json()
        version.current = result.version
        data = result.data
      } else {
        const raw = localStorage.getItem(key)
        data = raw ? JSON.parse(raw) : mode === 'demo' ? sample() : empty()
        if (!raw) localStorage.setItem(key, JSON.stringify(data))
        snapshot.current = localStorage.getItem(key)
      }
      if (!backupValid(data))
        throw Error(
          'The saved workspace could not be read. No changes were made.',
        )
      if (!cancelled) setDB(data)
    }
    read().catch((e) => {
      if (!cancelled) fail(e.message)
    })
    return () => {
      cancelled = true
    }
  }, [mode])
  function go(p, s = '') {
    if (cloud && (p === 'Contacts' || location.hash === '#contacts'))
      history.replaceState(null, '', location.pathname + location.search + (p === 'Contacts' ? '#contacts' : ''))
    setPage(p)
    search('')
    filterBy(s)
    show(null)
    toggle(false)
    window.scrollTo(0, 0)
  }
  function choose(m) {
    if (saving.current) return notify('Wait for your changes to finish saving.')
    if (m !== mode) {
      try {
        localStorage.setItem(prefix + 'mode', m)
      } catch {
        return notify('Enable browser storage first.')
      }
      setDB(null)
      scope('')
      switchMode(m)
    }
    go('Overview')
  }
  async function commit(next, message = 'Saved') {
    if (saving.current)
      return notify('Save in progress. Please retry this change.')
    if (!backupValid(next))
      return notify('Check the saved record and try again.')
    saving.current = true
    wait(true)
    try {
      if (remote) {
        const res = await fetch('/api/workspace', {
          method: 'PUT',
          signal: AbortSignal.timeout(30000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: next, version: version.current }),
        })
        if ([401, 403].includes(res.status) || res.redirected)
          throw Error('Open the CRM in a new tab and sign in, then return here and save again.')
        if (!res.ok)
          throw Error(
            res.status === 409
              ? 'Newer changes exist. Reload before editing.'
              : 'Cloud save failed. Check access and workspace size.',
          )
        version.current = (await res.json()).version
      } else {
        if (localStorage.getItem(key) !== snapshot.current)
          throw Error(
            'Workspace changed in another tab. Reload before editing.',
          )
        const raw = JSON.stringify(next)
        localStorage.setItem(key, raw)
        snapshot.current = raw
      }
      setDB(next)
      show(null)
      notify(message)
      if (client && !next.records.some((x) => x.id === client)) scope('')
    } catch (e) {
      notify(
        e.name === 'QuotaExceededError'
          ? 'Storage full. Export a backup before adding records.'
          : e.message,
      )
    } finally {
      saving.current = false
      wait(false)
    }
  }
  const change = (r, action) => {
    try {
      commit(save(db, r, action), action || 'Record saved')
    } catch (e) {
      notify(e.message)
    }
  }
  const del = (r) => {
    try {
      commit(remove(db, r), 'Record deleted')
    } catch (e) {
      notify(e.message)
    }
  }
  const edit = (r) => show(typeof r === 'string' ? { kind: r } : r)
  const close = () => show(null)
  useEffect(() => {
    function keydown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!modal && !saving.current) show('search')
      }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [modal])
  if (!db) return (
    <div className="empty" role="status">
      {problem || 'Opening LeadForce…'}
      {problem && <button className="outline" onClick={() => location.reload()}>Try again</button>}
    </div>
  )
  const clients = db.records.filter((x) => x.kind === 'Clients')
  const records = db.records.filter(
    (x) => !client || x.client === client || x.id === client,
  )
  const byId = new Map(db.records.map((x) => [x.id, x.name]))
  const lookup = (k) => byId.get(k)
  const contacts = records.filter((x) => x.kind === 'Contacts')
  const pending = records.filter(
    (x) => x.kind === 'Approvals' && x.status === 'Pending',
  ).length
  const reminders = records.filter(
    (x) =>
      (x.kind === 'Daily tasks' && x.status === 'Open' && x.date <= day()) ||
      (x.kind === 'Approvals' && x.status === 'Pending') ||
      (x.kind === 'Appointments' &&
        x.date === day() &&
        x.status !== 'Cancelled'),
  )
  const overview = page === 'Overview',
    kind =
      overview || page === 'Pipeline'
        ? 'Contacts'
        : page === 'District Bible'
          ? 'Organizations'
          : page
  const config = schema[kind]
  const options =
    kind === 'Contacts'
      ? stages
      : config?.slice(2).find(([key]) => key === 'status')?.[2] || []
  const all = records.filter((x) => x.kind === kind)
  const match = (x) =>
    [
      x.name,
      x.email,
      x.role,
      x.notes,
      x.company,
      x.body,
      x.phone,
      lookup(x.contact),
      lookup(x.client),
      lookup(x.organization),
    ]
      .join(' ')
      .toLowerCase()
      .includes(query.toLowerCase().trim())
  const items = all.filter(
    (x) => match(x) && (!filter || x.stage === filter || x.status === filter),
  )
  const props = {
    contacts,
    db,
    client,
    records,
    change,
    del,
    edit,
    go,
    lookup,
    commit,
    items,
    close,
  }
  function csv() {
    const fields = [
      'name',
      'email',
      'phone',
      'role',
      'organization',
      'client',
      'stage',
      'verified',
      'stop',
      'notes',
    ]
    download(
      'LeadForce-contacts.csv',
      Papa.unparse(
        {
          fields,
          data: items.map((x) =>
            fields.map((f) =>
              f === 'organization'
                ? lookup(x.organization) || x.company
                : f === 'client'
                  ? lookup(x.client)
                  : x[f],
            ),
          ),
        },
        { escapeFormulae: true },
      ),
    )
  }
  const message = toast && (
    <div role="status" className="toast">
      {toast}
    </div>
  )
  return (
    <div className={'shell ' + (sidebar ? 'flip' : '')}>
      {sidebar && <div className="shade" onClick={() => toggle(false)} />}
      <aside>
        <div className="brand">
          <svg viewBox="0 0 36 36" width="34" height="34">
            <path fill="#428aff" d="M10 3h12L10 24H0z" />
            <path fill="#87c4ff" d="M15 20l5-9h15l-5 9z" />
            <path fill="#3777fc" d="M10 32l5-9h12l-5 9z" />
          </svg>
          Lead<span>Force</span>
        </div>
        <button className="workspace" onClick={() => cloud ? go('Settings') : show('workspace')}>
          <span className="tile">
            <Layers size={16} />
          </span>
          {names[mode]}
          <ChevronsUpDown size={15} />
        </button>
        <nav>
          {Object.entries(groups).map(([title, links]) => (
            <section key={title}>
              <h4>{title}</h4>
              {Object.entries(links).map(([p, Icon]) => (
                <button
                  key={p}
                  className={page === p ? 'active' : ''}
                  onClick={() => go(p)}
                >
                  <Icon />
                  {p}
                  {p === 'Approvals' && pending > 0 && <em>{pending}</em>}
                </button>
              ))}
            </section>
          ))}
        </nav>
        <button
          className={'settings ' + (page === 'Settings' ? 'active' : '')}
          onClick={() => go('Settings')}
        >
          <Settings />
          Settings
        </button>
      </aside>
      <main>
        <header>
          <button aria-label="Toggle sidebar" onClick={() => toggle(!sidebar)}>
            <PanelLeft />
          </button>
          <i />
          <span className="crumb">
            Workspace <ChevronRight size={14} />
          </span>
          <b>{page}</b>
          <button className="search" onClick={() => show('search')}>
            <Search />
            Search workspace…<kbd>⌘ K</kbd>
          </button>
          <button
            className="bell"
            aria-label="Notifications"
            onClick={() => show('Notifications')}
          >
            <Bell />
            {reminders.length > 0 && <sup />}
          </button>
          <i />
          <button
            aria-label="Workspace settings"
            onClick={() => go('Settings')}
          >
            <span className="owner">LF</span>
          </button>
        </header>
        <div className="content">
          <div className="between heading">
            <div>
              <h1>{page}</h1>
              <p>
                {overview
                  ? new Date().toLocaleDateString('en-US', {
                      weekday: 'long',
                      month: 'long',
                      day: 'numeric',
                      year: 'numeric',
                    })
                  : subtitles[page] ||
                    {
                      Settings: 'Workspace storage, backups and privacy.',
                      Reports: 'Current pipeline and activity history.',
                    }[page] ||
                    all.length + ' records'}
                {overview && mode === 'demo' && (
                  <button className="link start" onClick={() => choose('mine')}>
                    Use my workspace <ArrowRight />
                  </button>
                )}
              </p>
            </div>
            <div className="row controls">
              {clients.length > 0 && page !== 'Settings' && (
                <select
                  aria-label="Client filter"
                  value={client}
                  onChange={(e) => {
                    scope(e.target.value)
                    search('')
                    filterBy('')
                  }}
                >
                  <option value="">All clients</option>
                  {clients.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              )}
              {kind === 'Contacts' && page !== 'Pipeline' && (
                <button className="outline" onClick={() => show('Import')}>
                  <Upload />
                  Import
                </button>
              )}
              {config && (
                <button className="primary" onClick={() => edit(kind)}>
                  <Plus />
                  Add {config[0]}
                </button>
              )}
            </div>
          </div>
          {overview && mode === 'mine' && !records.length && !client && (
            <article className="panel welcome">
              <h2>Start with a client</h2>
              <p>
                Add the business you represent, then add or import its contacts.{' '}
                {remote
                  ? 'Changes save to your private cloud workspace.'
                  : 'This workspace saves in this browser only. Use Settings to back up your work.'}
              </p>
              <button className="outline" onClick={() => edit('Clients')}>
                <Plus />
                Add client
              </button>
            </article>
          )}
          {overview ? (
            <Overview {...props} />
          ) : page === 'Settings' ? (
            <Preferences {...props} {...{ remote, mode, choose, notify }} />
          ) : page === 'Reports' ? (
            <Reports {...props} />
          ) : (
            <>
              <div className="row toolbar">
                <input
                  placeholder={'Search ' + kind.toLowerCase() + '…'}
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                {options.length > 0 && (
                  <select
                    aria-label="Filter"
                    value={filter}
                    onChange={(e) => filterBy(e.target.value)}
                  >
                    <option value="">
                      All {kind === 'Contacts' ? 'stages' : 'statuses'}
                    </option>
                    {options.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                )}
                <small>{items.length} results</small>
                {page === 'Contacts' && (
                  <button className="outline" onClick={csv}>
                    <Download />
                    Export CSV
                  </button>
                )}
              </div>
              {page === 'Pipeline' ? (
                <Pipeline {...props} contacts={items} />
              ) : page === 'District Bible' ? (
                <Districts {...props} />
              ) : (
                <article className="panel listing">
                  {page === 'Daily tasks' ? (
                    <Tasks {...props} />
                  ) : (
                    <Table {...props} />
                  )}
                </article>
              )}
            </>
          )}
        </div>
      </main>
      {modal && (
        <div className="modalwrap">
          {typeof modal === 'object' ? (
            <Form key={modal.kind + (modal.id || '')} item={modal} {...props} />
          ) : modal === 'Import' ? (
            <Import {...props} />
          ) : modal === 'workspace' ? (
            <Dialog title="Choose workspace" close={close}>
              {Object.entries(names).map(([k, n]) => (
                <button className="choice" key={k} onClick={() => choose(k)}>
                  <Layers />
                  <div>
                    {n}
                    <small>
                      {k === 'demo'
                        ? 'Explore fictional sample records'
                        : cloud
                          ? 'Private cloud records'
                          : 'Your records · saved in this browser only'}
                    </small>
                  </div>
                  {k === mode && <Check />}
                </button>
              ))}
            </Dialog>
          ) : (
            <Finder
              {...props}
              alerts={modal === 'Notifications'}
              records={modal === 'Notifications' ? reminders : records}
            />
          )}
        </div>
      )}
      {modal ? null : message}
      {busy && <SavingDialog />}
      {modal && toast && <ModalMessage text={toast} />}
    </div>
  )
}
// A top-layer modal also blocks controls inside an already-open editor.
function SavingDialog() {
  const ref = useRef()
  React.useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="saving"
      aria-label="Saving changes"
      onCancel={(event) => event.preventDefault()}
    >
      <div role="status">Saving changes…</div>
    </dialog>
  )
}
function ModalMessage({ text }) {
  const ref = useRef()
  useEffect(() => {
    ref.current.showPopover?.()
  }, [])
  return (
    <div ref={ref} className="toast" popover="manual">
      {text}
    </div>
  )
}
function Finder({ alerts, records, edit, close, lookup }) {
  const [q, set] = useState('')
  const list = records
    .filter((x) =>
      [x.name, x.email, x.role, lookup(x.organization), lookup(x.client)]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase()),
    )
    .slice(0, alerts ? undefined : 40)
  return (
    <Dialog
      title={
        alerts ? 'Due tasks, reviews and appointments' : 'Search workspace'
      }
      close={close}
    >
      {!alerts && (
        <input
          autoFocus
          placeholder="Search by name, email, role or organization"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
      )}
      {list.map((x) => (
        <button className="choice" key={x.id} onClick={() => edit(x)}>
          <Avatar name={x.name} />
          <div>
            {x.name}
            <small>
              {x.kind} · {x.email || x.date || lookup(x.client)}
            </small>
          </div>
          <ChevronRight />
        </button>
      ))}
      {!list.length && (
        <p>{alerts ? 'You’re all caught up.' : 'No matching records.'}</p>
      )}
    </Dialog>
  )
}
function Districts({ items, records, edit }) {
  return (
    <div className="districts">
      {!items.length && <p>Add an organization to start a district profile.</p>}
      {items.map((r) => (
        <article key={r.id} className="panel">
          <button onClick={() => edit(r)}>
            <Building2 />
            {r.name}
            <ChevronRight />
          </button>
          <p>{r.district || r.notes || r.state}</p>
          {records
            .filter((x) => x.organization === r.id)
            .map((x) => (
              <button className="choice" key={x.id} onClick={() => edit(x)}>
                {x.name}
                <Badge text={x.stage || x.status} />
              </button>
            ))}
        </article>
      ))}
    </div>
  )
}
function Reports({ records, db, client, contacts }) {
  const sum = (status) =>
    records
      .filter((x) => x.kind === 'Billing' && x.status === status)
      .reduce((a, x) => a + Number(x.amount), 0)
  return (
    <div className="grid">
      <article className="panel">
        <h2>Contact pipeline</h2>
        {stages.map((s) => (
          <p className="between" key={s}>
            <Badge text={s} />
            {contacts.filter((x) => x.stage === s).length}
          </p>
        ))}
        <h2>Invoices</h2>
        {['Paid', 'Unpaid', 'Overdue'].map((s) => (
          <p className="between" key={s}>
            {s}
            <b>${sum(s).toFixed(2)}</b>
          </p>
        ))}
      </article>
      <article className="panel">
        <h2>Activity history</h2>
        {!db.history.length && <p>Your changes will appear here.</p>}
        {db.history
          .filter((x) => !client || x.client === client)
          .map((x, i) => (
            <p key={i}>
              {x.text}
              <small>{new Date(x.time).toLocaleString()}</small>
            </p>
          ))}
      </article>
    </div>
  )
}
function Preferences({ db, remote, choose, mode, commit, notify }) {
  const [restore, set] = useState(null)
  return (
    <div className="grid">
      <article className="panel">
        <h2>{names[mode]}</h2>
        <p>
          {remote
            ? 'Cloud storage for the authenticated owner.'
            : 'Records stay in this browser on this device. Clearing browser data, moving the HTML file or using private browsing can lose access. Save a backup regularly and keep it private.'}
        </p>
        {remote ? <a className="outline" href="/cdn-cgi/access/logout">Sign out</a> : <button
          className="primary"
          onClick={() => choose(mode === 'mine' ? 'demo' : 'mine')}
        >
          Switch to {names[mode === 'mine' ? 'demo' : 'mine']}
        </button>}
        <h3>Backup and restore</h3>
        <button
          className="outline"
          onClick={() =>
            download(
              'LeadForce-' + mode + '-' + day() + '.json',
              JSON.stringify(db),
            )
          }
        >
          <Download />
          Save backup
        </button>
        <label>
          Restore a LeadForce backup
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              set(null)
              try {
                const d = JSON.parse(await e.target.files[0].text())
                if (!backupValid(d)) throw Error()
                set(d)
              } catch {
                notify('Invalid backup file')
              }
            }}
          />
        </label>
        {restore && (
          <>
            <p>
              Replace all {db.records.length} records with{' '}
              {restore.records.length} records? Save a backup first.
            </p>
            <button
              className="outline"
              onClick={() => {
                commit(restoreWorkspace(db, restore), 'Backup restored')
                set(null)
              }}
            >
              Confirm replacement
            </button>
          </>
        )}
      </article>
      <article className="panel">
        <h2>Outreach controls</h2>
        <p>
          Live email delivery is off. Verification is manual. Draft approval
          records your decision without contacting anyone.
        </p>
        <h3>Suppressed addresses ({db.blocked.length})</h3>
        {db.blocked.map((e) => (
          <p key={e}>{e}</p>
        ))}
      </article>
    </div>
  )
}
createRoot(document.getElementById('root')).render(<App />)
