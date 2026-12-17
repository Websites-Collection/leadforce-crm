import { useEffect, useState } from 'react';
import { useCrm } from '../context/CrmContext';
import { states, ids, queries } from '../lib/districtCatalog.json';
import { disposition, evidenceIssue, reviewSteps } from '../lib/districtFlow';

const panel =
  'rounded-lg border border-white/10 bg-[#14181D] p-5 text-sm text-slate-300 space-y-4';
const field =
  'bg-[#0D0F12] rounded-md border border-white/15 p-2 w-full min-w-0 text-sm';
const action =
  'bg-orange-600 hover:bg-orange-500 disabled:opacity-40 rounded-md text-white font-semibold px-4 py-2 text-xs';
const heading = 'font-semibold text-white cursor-pointer';
const today = () => new Date().toISOString().slice(0, 10);

export function Coverage() {
  const [state, setState] = useState('CALIFORNIA');
  const row = states.find((s) => s.state === state)!;
  return (
    <section className={panel}>
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <h2 className={heading}>District Bible</h2>
          <p>
            Dec 14, 2026 · 5,250 records across 51 jurisdictions · 12 confirmed
            identities
          </p>
        </div>
        <select
          aria-label="District state"
          className={field + ' max-w-xs'}
          value={state}
          onChange={(e) => setState(e.target.value)}
        >
          {[...states]
            .sort((a, b) => a.state.localeCompare(b.state))
            .map((s) => (
              <option key={s.state}>{s.state}</option>
            ))}
        </select>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        {Object.entries(row)
          .slice(1)
          .map(([k, v]) => (
            <div key={k} className="border-l border-white/15 pl-3">
              <div className="uppercase text-xs text-slate-400">
                {k === 'check' ? 'ID checks' : k}
              </div>
              <strong className="text-xl text-white">{v}</strong>
            </div>
          ))}
      </div>
      <p className="text-xs">
        Aliases, holds and ID checks can overlap. Confirmation covers district
        identity only.
      </p>
      {ids
        .filter((d) => d.state === state)
        .map((d) => (
          <a
            key={d.id}
            className="block text-orange-300 underline"
            href={d.url}
            target="_blank"
            rel="noreferrer"
          >
            {d.district} · NCES {d.nces} · checked {d.checked}
          </a>
        ))}
      {!row.confirmed && <p>No confirmed identities in this snapshot.</p>}
    </section>
  );
}

export function ResearchDesk() {
  const { tasks, createTask, navigate } = useCrm();
  const [index, select] = useState(0),
    [url, setUrl] = useState(''),
    [pub, setPub] = useState(''),
    [found, setFound] = useState(today);
  const [status, setStatus] = useState('Unverified'),
    [note, setNote] = useState(''),
    [busy, setBusy] = useState(false);
  const q = queries[index];
  const detail = [
    q.category,
    status,
    'Published ' + (pub || 'unknown'),
    'Found ' + found,
    url.trim(),
    note.trim(),
  ].join(' · ');
  const issue = evidenceIssue(url.trim(), pub, found, today());
  const duplicate = tasks.some(
    (t) =>
      t.category === 'Signals' &&
      t.description.split(' · ')[4] === url.trim() &&
      url.trim(),
  );
  async function queue() {
    setBusy(true);
    try {
      await createTask({
        clientId: 'agency',
        title: 'Verify · ' + q.name,
        description: detail,
        category: 'Signals',
        priority: 'High',
        dueLabel: 'Today',
        requiresApproval: true,
      });
      navigate('approvals');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className={panel}>
      <summary className={heading}>
        Retirement research · 16 active queries · 4 draft templates
      </summary>
      <p>
        Manual search · TX, CA, AZ, FL and NV. Registry status does not indicate
        a running schedule.
      </p>
      <select
        aria-label="Research query"
        value={index}
        className={field}
        onChange={(e) => {
          select(Number(e.target.value));
          setUrl('');
          setPub('');
          setNote('');
          setStatus('Unverified');
          setFound(today());
        }}
      >
        {queries.map((item, i) => (
          <option key={item.name} value={i}>
            {item.name} · {item.status}
          </option>
        ))}
      </select>
      <p>
        {q.cadence} · Source audit {q.audit} ·{' '}
        <a
          className="underline text-orange-300"
          href={q.url}
          target="_blank"
          rel="noreferrer"
        >
          Configured source
        </a>
      </p>
      <p className="font-mono text-xs break-words">{q.query}</p>
      {q.status === 'Draft' ? (
        <p>
          Draft only. Confirm the district and its official domain before use.
        </p>
      ) : (
        <>
          <a
            target="_blank"
            rel="noreferrer"
            className="inline-block text-orange-300 underline"
            href={
              'https://www.google.com/search?q=' + encodeURIComponent(q.query)
            }
          >
            Search for publications ↗
          </a>
          <p>
            Check the original publisher. A district announcement alone cannot
            establish anyone’s retirement plans.
          </p>
          <input
            className={field}
            aria-label="Original source"
            placeholder="Direct publication URL"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <div className="grid md:grid-cols-3 gap-3">
            <label>
              Publication date
              <input
                type="date"
                className={field}
                value={pub}
                onChange={(e) => setPub(e.target.value)}
              />
            </label>
            <label>
              Discovery date (UTC)
              <input
                type="date"
                className={field}
                value={found}
                onChange={(e) => setFound(e.target.value)}
              />
            </label>
            <label>
              Publisher status
              <select
                className={field}
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                {[
                  'Unverified',
                  'Proposed',
                  'Adopted',
                  'Effective',
                  'Recognition',
                  'Workshop',
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          </div>
          <textarea
            className={field}
            value={note}
            placeholder="Affected group, change and effective date if stated"
            onChange={(e) => setNote(e.target.value)}
          />
          <p className="text-xs">
            {duplicate
              ? 'Already queued in loaded tasks.'
              : issue || 'Research review only. No enrollment.'}{' '}
            · {detail.length}/500
          </p>
          <button
            className={action}
            disabled={
              busy ||
              duplicate ||
              !!issue ||
              !note.trim() ||
              detail.length > 500
            }
            onClick={queue}
          >
            Queue evidence review
          </button>
        </>
      )}
    </details>
  );
}

const checks = [
  'Current individual evidence, educator role and professional directory verified',
  'Employer, work location, license and advisor eligibility verified',
  'Mailbox valid, no catch-all or unknown result',
  'Suppression and weekly enrollment checked',
  'Calendar and published booking page checked',
  'Sender, template and footer approved',
];
export function CampaignDesk() {
  const {
    clients,
    contacts,
    inquiries,
    appointments,
    sequences,
    createSequence,
    createTask,
    tasks,
    navigate,
  } = useCrm();
  const [id, choose] = useState(''),
    [event, setEvent] = useState('New'),
    [done, mark] = useState<string[]>([]),
    [busy, setBusy] = useState(false);
  const person = contacts.find((c) => c.id === id);
  const client = clients.find((c) => c.id === person?.clientId);
  const email = person?.email.trim().toLowerCase();
  const [state, setState] = useState('');
  const [lookup, setLookup] = useState({key:'', message:''});
  const advisor = client?.name.trim().toLowerCase();
  const district = person?.district.trim() || person?.company.trim() || '';
  const lookupKey = JSON.stringify([id,advisor,state,district,email]);
  useEffect(() => {
    mark([]);
    if (advisor !== 'alberto crespo' || !state || !district) return;
    const controller = new AbortController();
    setLookup({key:lookupKey,message:'Checking district…'});
    fetch('/api/review/territory', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({state,district}), signal:controller.signal
    }).then(async response => {
      if (!response.ok) throw Error();
      const result = await response.json();
      if (!controller.signal.aborted) setLookup({key:lookupKey,message:result.matched === true ? '' :
        'Hold. Check the exact district name, exclusions and unresolved locations.'});
    }).catch(() => {
      if (!controller.signal.aborted) setLookup({key:lookupKey,message:'District check unavailable. Confirm Cloudflare Access and retry.'});
    });
    return () => controller.abort();
  }, [lookupKey,advisor,state,district]);
  const reason = !state ? 'Select the verified work state.' :
    advisor === 'ryan cahill' ? (state === 'CA' ? '' : 'California only.') :
    advisor !== 'alberto crespo' ? 'Advisor not approved for this campaign.' :
    !district ? 'District required.' :
    lookup.key !== lookupKey ? 'Checking district…' : lookup.message;
  const reply = inquiries.some(
    (r) =>
      r.contactEmail.trim().toLowerCase() === email,
  );
  const booking = appointments.some(
    (a) =>
      a.status !== 'Cancelled' &&
      a.prospectName.trim().toLowerCase() ===
        (person?.firstName + ' ' + person?.lastName).trim().toLowerCase(),
  );
  const existing =
    person?.stage === 'Booked' || booking
      ? 'Booking'
      : person?.stage === 'Replied' || reply
        ? 'Reply'
        : null;
  const result = disposition(
    event === 'New' ? existing || event : event,
    !!person?.verified && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || ""),
    contacts.filter(
      (c) =>
        c.email.trim().toLowerCase() === email,
    ).length > 1,
  );
  const name = '[Review] Five-day retirement · ' + id;
  const title = result + ' · ' + id;
  const review = result === 'Review';
  const hold = tasks.some(
    (t) =>
      t.category === 'Leads' &&
      (t.title.endsWith(' · ' + id) ||
        (!!email &&
          t.description.toLowerCase().split(' · ').includes(email))) &&
      (t.title.startsWith('Suppress across campaigns') ||
        t.status !== 'Completed'),
  );
  const blocked = review
    ? !!reason || hold ||
      done.length !== checks.length ||
      client?.status !== 'Active' ||
      person?.stage !== 'Qualified' ||
      sequences.some((s) => s.name === name)
    : tasks.some((t) => t.title === title);
  async function save() {
    if (!person || blocked || busy) return;
    setBusy(true);
    try {
      if (review)
        await createSequence({
          clientId: person.clientId,
          name,
          triggerType: 'Manual Enroll',
          reviewOnly: true,
        });
      else {
        await createTask({
          clientId: person.clientId,
          title,
          description: [
            event,
            existing,
            person.firstName,
            person.lastName,
            person.email,
            'Confirm stop in provider before further outreach.',
          ]
            .filter(Boolean)
            .join(' · '),
          category: 'Leads',
          priority: 'High',
          dueLabel: 'Today',
          requiresApproval: false,
        });
        navigate('daily-tasks');
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className={panel}>
      <summary className={heading}>
        Email automation · five-day retirement review
      </summary>
      <p>
        Prepare three email drafts with two follow-up checks. Sending, booking
        and provider suppression require separate confirmation.
      </p>
      <div className="grid md:grid-cols-2 gap-3">
        <select
          aria-label="Work contact"
          className={field}
          value={id}
          onChange={(e) => {
            setState('');
            choose(e.target.value);
            mark([]);
            setEvent('New');
          }}
        >
          <option value="">Choose a work contact</option>
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.firstName} {c.lastName} · {c.email} · {c.district}
            </option>
          ))}
        </select>
        <select
          className={field}
          aria-label="Campaign event"
          value={event}
          onChange={(e) => {
            setEvent(e.target.value);
            mark([]);
          }}
        >
          {[
            'New',
            'Reply',
            'Booking',
            'Bounce',
            'Opt-out',
            'Complaint',
            'Uncertain delivery',
            'No response after day 5',
          ].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      {person && (
        <>
          <p>
            {client?.name || 'Unassigned'} · {person.stage} · {result}
          </p>
          {review && (
            <>
              <label className="block">Verified work state · {district || 'District missing'}
                <select className={field} value={state} onChange={e=>{setState(e.target.value);mark([])}}>
                  <option value="">Select state</option>
                  <option value="CA">California · primary</option>
                  <option value="TX">Texas · supplemental</option>
                </select>
              </label>
              <p role="status" className="text-amber-300">{reason || 'Territory matched. Complete the checks below.'}</p>
              {sequences.some(s=>s.name===name) && <p>Review draft already saved for this contact.</p>}
              {hold && (
                <p>
                  Existing stop or hold on this contact. Review Daily Tasks.
                </p>
              )}
              <p>
                Requires an active client and qualified contact. One review
                draft per contact.
              </p>
              {!reason && !hold && <details>
                <summary className={heading}>Preview three internal email drafts</summary>
                {reviewSteps().filter((_,i)=>i%2===1).map(step=><article key={step.id} className="mt-4">
                  <strong>{step.title}</strong><p className="whitespace-pre-line">{step.detail}</p>
                </article>)}
              </details>}
              {checks.map((c) => (
                <label key={c} className="block">
                  <input
                    type="checkbox"
                    checked={done.includes(c)}
                    onChange={(e) =>
                      mark(
                        e.target.checked
                          ? [...done, c]
                          : done.filter((x) => x !== c),
                      )
                    }
                  />{' '}
                  {c}
                </label>
              ))}
            </>
          )}
          <button className={action} disabled={busy || blocked} onClick={save}>
            {review ? 'Create five-day review draft' : 'Queue manual action'}
          </button>
        </>
      )}
    </details>
  );
}
