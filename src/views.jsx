import React, { useState } from 'react'
import {
  ArrowRight,
  ChevronRight,
  Check,
  Users,
  CalendarDays,
  ClipboardCheck,
  Clock3,
  Plus,
  Target,
  ExternalLink,
} from 'lucide-react'
import { day, stages, gate } from './model'

export const dateText = (d) =>
  d
    ? new Date(d + 'T12:00').toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      })
    : ''
const timeText = (t) =>
  t
    ? new Date(day() + 'T' + t).toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      })
    : ''
export const colors = ['blue', 'purple', 'teal', 'amber', 'pink', 'gray']
export function Avatar({ name }) {
  return (
    <span
      className={'avatar ' + colors[(name.charCodeAt(0) + name.length) % 5]}
    >
      {name
        .split(/\s+/)
        .slice(0, 2)
        .map((x) => x[0])
        .join('')}
    </span>
  )
}
export function Badge({ text }) {
  const color = stages.includes(text)
    ? colors[stages.indexOf(text)]
    : ['Verified', 'Confirmed', 'Approved', 'Done', 'Paid'].includes(text)
      ? 'teal'
      : ['High', 'Rejected', 'Opt-out', 'Bounce', 'Suppressed'].includes(text)
        ? 'pink'
        : ['Medium', 'Pending', 'Proposal', 'Unpaid'].includes(text)
          ? 'amber'
          : 'blue'
  return text ? <span className={'badge ' + color}>{text}</span> : null
}
function link(points) {
  return points.reduce((d, [x, y], i) => {
    if (!i) return 'M' + x + ',' + y
    const [a, b] = points[i - 1],
      dx = (x - a) * 0.42
    return (
      d +
      ' C' +
      (a + dx) +
      ',' +
      b +
      ' ' +
      (x - dx) +
      ',' +
      y +
      ' ' +
      x +
      ',' +
      y
    )
  }, '')
}
function Plot({ points, color, label, height, width }) {
  const d = link(points)
  return (
    <g style={{ color: 'var(--' + color + ')' }}>
      <defs>
        <linearGradient id={label} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity=".32" />
          <stop offset="100%" stopColor="currentColor" stopOpacity=".01" />
        </linearGradient>
      </defs>
      <path
        d={d + ' L' + width + ',' + height + ' H0 Z'}
        fill={'url(#' + label + ')'}
      />
      <path
        d={d}
        stroke="currentColor"
        fill="none"
        strokeWidth={width < 100 ? 1.7 : 2.6}
        vectorEffect="non-scaling-stroke"
      />
    </g>
  )
}
function Metric({ name, items, color, Icon, go }) {
  const counts = Array.from(
    { length: 14 },
    (_, i) => items.filter((x) => x.created === day(i - 13)).length,
  )
  const recent = counts.slice(-7).reduce((a, b) => a + b, 0)
  const points = counts.map((n, i) => [
    i * 6,
    32 - (29 * n) / Math.max(1, ...counts),
  ])
  return (
    <button className="metric panel" onClick={go}>
      <div className="row">
        <span className={'icon ' + color}>
          <Icon size={17} />
        </span>
        {name}
      </div>
      <strong>{items.length.toLocaleString()}</strong>
      <small>
        <b style={{ color: 'var(--' + color + ')' }}>+{recent}</b> last 7 days
      </small>
      <svg viewBox="0 0 78 35" aria-hidden="true">
        <Plot {...{ points, color, label: color, width: 78, height: 35 }} />
      </svg>
    </button>
  )
}
function Activity({ contacts }) {
  const [range, setRange] = useState(14),
    [focus, setFocus] = useState(null)
  const days = Array.from({ length: range }, (_, i) => day(i + 1 - range))
  const counts = days.map((d) => contacts.filter((x) => x.created === d))
  const data = [
    counts.map((x) => x.length),
    counts.map((x) => x.filter((c) => c.stage === 'Qualified').length),
  ]
  const max = Math.max(4, Math.ceil(Math.max(...data[0]) / 4) * 4)
  return (
    <article className="panel chart">
      <div className="between">
        <h2>Lead activity</h2>
        <select
          className="compact"
          aria-label="Activity range"
          value={range}
          onChange={(e) => {
            setFocus(null)
            setRange(+e.target.value)
          }}
        >
          {[7, 14, 30].map((n) => (
            <option key={n} value={n}>
              Last {n} days
            </option>
          ))}
        </select>
      </div>
      <div className="row legend">
        <span>New contacts</span>
        <span>Qualified leads</span>
      </div>
      <div
        className="plot"
        onPointerLeave={() => setFocus(null)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          setFocus(
            Math.max(
              0,
              Math.min(
                range - 1,
                Math.round(((e.clientX - r.left) / r.width) * (range - 1)),
              ),
            ),
          )
        }}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <div className="gridline" key={i} style={{ top: i * 25 + '%' }}>
            <small>{max - (i * max) / 4}</small>
          </div>
        ))}
        <svg viewBox="0 0 540 160" preserveAspectRatio="none">
          {data.map((series, i) => (
            <Plot
              key={i}
              points={series.map((v, j) => [
                (540 * j) / (range - 1),
                160 - (160 * v) / max,
              ])}
              color={['blue', 'teal'][i]}
              label={'area' + i}
              width={540}
              height={160}
            />
          ))}
        </svg>
        {days.map(
          (d, i) =>
            i % Math.ceil(range / 7) === 0 && (
              <small
                key={i}
                className="axis"
                style={{ left: (100 * i) / (range - 1) + '%' }}
              >
                {dateText(d)}
              </small>
            ),
        )}
        {focus !== null && (
          <div
            className="guide"
            style={{ left: (focus * 100) / (range - 1) + '%' }}
          >
            <div style={focus > range / 2 ? { right: 7 } : { left: 7 }}>
              {dateText(days[focus])}
              <br />
              {data[0][focus]} new · {data[1][focus]} qualified
            </div>
          </div>
        )}
      </div>
    </article>
  )
}
export function Tasks({ items, edit, change, mini }) {
  const ordered = mini
    ? items
    : [...items].sort((a, b) =>
        (a.date + a.time).localeCompare(b.date + b.time),
      )
  return (
    <div className="tasks">
      {!items.length && <p>No tasks due. Enjoy the clear schedule.</p>}
      {ordered.map((r) => (
        <div className={'row task ' + r.status} key={r.id}>
          <button
            aria-label={'Toggle ' + r.name}
            className="check"
            onClick={() =>
              change({ ...r, status: r.status === 'Done' ? 'Open' : 'Done' })
            }
          >
            {r.status === 'Done' && <Check size={13} />}
          </button>
          <button className="flex" onClick={() => edit(r)}>
            <b>{r.name}</b>
            <small className="row">
              <Clock3 size={12} />
              {!mini && dateText(r.date)} {timeText(r.time)}
            </small>
          </button>
          <Badge text={r.priority} />
        </div>
      ))}
    </div>
  )
}
export function Table({ items, edit, lookup, db, mini }) {
  if (!items.length) return <p className="empty">No records to show.</p>
  const contacts = items[0].kind === 'Contacts',
    approvals = items[0].kind === 'Approvals'
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {(contacts
              ? [
                  'Contact',
                  'Organization',
                  'Stage',
                  mini ? '' : 'Email',
                  mini ? '' : 'Client',
                  '',
                ]
              : ['Name', 'Details', 'Client', 'Status', '']
            ).map(
              (s, i) => (s || i === (contacts ? 5 : 4)) && <th key={i}>{s}</th>,
            )}
          </tr>
        </thead>
        <tbody>
          {items.map((r) => {
            const reason = approvals && gate(db, r)
            return (
              <tr key={r.id} onClick={() => edit(r)}>
                <td>
                  <button>
                    {contacts && <Avatar name={r.name} />}
                    <div>
                      <b>{r.name}</b>
                      <small>
                        {contacts
                          ? r.role
                          : lookup(r.contact) || lookup(r.organization)}
                      </small>
                    </div>
                  </button>
                </td>
                {contacts ? (
                  <>
                    <td>{lookup(r.organization) || r.company || '—'}</td>
                    <td>
                      <Badge text={r.stage} />
                    </td>
                    {!mini && (
                      <>
                        <td>
                          {r.email}
                          <small>{r.stop || r.verified}</small>
                        </td>
                        <td>{lookup(r.client) || 'Unassigned'}</td>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <td>
                      {r.date
                        ? dateText(r.date) + ' ' + timeText(r.time)
                        : r.amount
                          ? '$' + r.amount
                          : r.state ||
                            r.territory ||
                            r.body ||
                            r.publication ||
                            r.notes ||
                            '—'}
                      {r.url && (
                        <a
                          href={r.url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                        >
                          Source <ExternalLink size={12} />
                        </a>
                      )}
                    </td>
                    <td>{lookup(r.client) || '—'}</td>
                    <td>
                      <Badge text={r.status} />
                      {reason && <small>{reason}</small>}
                    </td>
                  </>
                )}
                <td>
                  <ChevronRight size={15} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
export function Pipeline({ contacts, edit, change, lookup }) {
  return (
    <div className="board">
      {stages.map((stage) => {
        const items = contacts.filter((x) => x.stage === stage)
        return (
          <section
            key={stage}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const r = contacts.find(
                (x) => x.id === e.dataTransfer.getData('text/plain'),
              )
              if (r) change({ ...r, stage })
            }}
          >
            <div className="between">
              <Badge text={stage} />
              {items.length}
            </div>
            {items.map((r) => (
              <article
                key={r.id}
                className="panel"
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/plain', r.id)}
              >
                <button onClick={() => edit(r)}>
                  <Avatar name={r.name} />
                  {r.name}
                </button>
                <p>{lookup(r.organization) || r.company || r.role}</p>
                <select
                  aria-label={'Stage for ' + r.name}
                  value={stage}
                  onChange={(e) => change({ ...r, stage: e.target.value })}
                >
                  {stages.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </article>
            ))}
          </section>
        )
      })}
    </div>
  )
}
export function Overview(props) {
  const { go, records, contacts, edit } = props
  const tasks = records
    .filter((r) => r.kind === 'Daily tasks' && r.date === day())
    .sort(
      (a, b) =>
        Number(a.status === 'Done') - Number(b.status === 'Done') ||
        a.time.localeCompare(b.time),
    )
  const metrics = [
    ['Total contacts', contacts, 'blue', Users, 'Contacts'],
    [
      'Qualified leads',
      contacts.filter((c) => c.stage === 'Qualified'),
      'teal',
      Target,
      'Pipeline',
    ],
    [
      'Pending approvals',
      records.filter((r) => r.kind === 'Approvals' && r.status === 'Pending'),
      'amber',
      ClipboardCheck,
      'Approvals',
    ],
    [
      'Appointments',
      records.filter(
        (r) =>
          r.kind === 'Appointments' &&
          r.status === 'Confirmed' &&
          r.date >= day(),
      ),
      'purple',
      CalendarDays,
      'Appointments',
    ],
  ]
  const title = (name, page) => (
    <div className="between">
      <h2>{name}</h2>
      <button className="link" onClick={() => go(page)}>
        View all <ArrowRight size={14} />
      </button>
    </div>
  )
  return (
    <>
      <div className="metrics">
        {metrics.map(([name, items, color, Icon, page]) => (
          <Metric
            key={name}
            {...{ name, items, color, Icon, go: () => go(page) }}
          />
        ))}
      </div>
      <div className="grid">
        <Activity contacts={contacts} />
        <article className="panel today">
          {title("Today's tasks", 'Daily tasks')}
          <Tasks {...props} mini items={tasks.slice(0, 4)} />
          <button className="link" onClick={() => edit('Daily tasks')}>
            <Plus size={15} />
            Add task
          </button>
        </article>
        <article className="panel recent">
          {title('Recent contacts', 'Contacts')}
          <Table {...props} mini items={contacts.slice(0, 5)} />
        </article>
        <article className="panel">
          {title('Pipeline overview', 'Pipeline')}
          <div className="bars">
            {stages.map((s, i) => {
              const n = contacts.filter((x) => x.stage === s).length
              return (
                <button key={s} onClick={() => go('Pipeline', s)}>
                  <span>{s}</span>
                  <div>
                    <div
                      style={{
                        background: 'var(--' + colors[i] + ')',
                        width: (100 * n) / (contacts.length || 1) + '%',
                      }}
                    />
                  </div>
                  <b>{n}</b>
                </button>
              )
            })}
          </div>
        </article>
      </div>
    </>
  )
}
