import { useEffect, useState } from 'react';
import { ArrowRight, Bot, CheckCircle2, Gauge, Trash2, X } from 'lucide-react';
import { useCrm } from '../context/CrmContext';
import { formatCurrency } from '../lib/validation';
import type { ContactStage } from '../types/crm';

const STAGES: ContactStage[] = ['Signal Detected', 'Qualified', 'Sequenced', 'Replied', 'Booked'];

export function RecordDrawer() {
  const {
    drawer,
    openDrawer,
    clients,
    contacts,
    signals,
    tasks,
    sequences,
    updateContact,
    deleteContact,
    updateSignalStatus,
    convertSignalToContact,
    updateTaskStatus,
    navigate,
    runLocalAgent,
    scoreLocalRecord,
  } = useCrm();

  const [tab, setTab] = useState<'overview' | 'notes' | 'sequences'>('overview');
  const [notesDraft, setNotesDraft] = useState('');
  const [agentBusy, setAgentBusy] = useState(false);
  const [scoreBusy, setScoreBusy] = useState(false);
  const [agentNote, setAgentNote] = useState<{
    summary: string;
    recommendations: string[];
    model?: string;
    fallback?: boolean;
  } | null>(null);
  const [decisionScore, setDecisionScore] = useState<{
    pursueProbability: number;
    pursueConfidence: number;
    priority: 'immediate' | 'nurture' | 'monitor' | 'disqualify';
    readinessScore: number;
    readinessMax: number;
    readinessLabel: string;
    model: string;
    fallback?: boolean;
  } | null>(null);

  const contact = drawer?.kind === 'contact' ? contacts.find((c) => c.id === drawer.id) : null;
  const signal = drawer?.kind === 'signal' ? signals.find((s) => s.id === drawer.id) : null;
  const task = drawer?.kind === 'task' ? tasks.find((t) => t.id === drawer.id) : null;

  useEffect(() => {
    setTab('overview');
    setAgentNote(null);
    setDecisionScore(null);
    if (contact) {
      setNotesDraft(contact.notes);
    }
  }, [drawer?.kind, drawer?.id, contact?.id]);

  const handleAnalyzeContact = async () => {
    if (!contact) return;
    setAgentBusy(true);
    try {
      const res = await runLocalAgent('analyze-contact', {
        name: `${contact.firstName} ${contact.lastName}`,
        title: contact.title,
        company: contact.company,
        stage: contact.stage,
        district: contact.district,
        notes: contact.notes,
      });
      setAgentNote(res);
    } catch {
      // Error surfaced via banner
    } finally {
      setAgentBusy(false);
    }
  };

  const handleAnalyzeSignal = async () => {
    if (!signal) return;
    setAgentBusy(true);
    try {
      const res = await runLocalAgent('analyze-signal', {
        title: signal.title,
        company: signal.company,
        category: signal.category,
        confidence: signal.confidence,
        summary: signal.summary,
        district: signal.district,
      });
      setAgentNote(res);
    } catch {
      // Error surfaced via banner
    } finally {
      setAgentBusy(false);
    }
  };

  const handleScoreRecord = async (kind: 'signal' | 'contact') => {
    setScoreBusy(true);
    try {
      const ctx =
        kind === 'signal' && signal
          ? {
              title: signal.title,
              company: signal.company,
              category: signal.category,
              confidence: signal.confidence,
              summary: signal.summary,
              district: signal.district,
            }
          : contact
          ? {
              name: `${contact.firstName} ${contact.lastName}`,
              title: contact.title,
              company: contact.company,
              stage: contact.stage,
              district: contact.district,
              notes: contact.notes,
            }
          : {};
      const res = await scoreLocalRecord(kind, ctx);
      setDecisionScore(res);
    } catch {
      // Error surfaced via banner
    } finally {
      setScoreBusy(false);
    }
  };

  if (!drawer || (!contact && !signal && !task)) return null;

  const clientName = (clientId: string) =>
    clients.find((c) => c.id === clientId)?.name || 'Agency Operations';

  const inputClass =
    'w-full px-2.5 py-1.5 text-sm bg-[#0D0F12] text-[#F1F4F9] border border-white/[0.10] rounded-[6px] focus:outline-none focus:border-[#FF5A36]';
  const labelClass =
    'block font-mono-num text-[10.5px] uppercase tracking-[0.08em] text-[#7E8B9B] mb-1.5';

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
        onClick={() => openDrawer(null)}
      />
      <aside className="relative z-10 w-full max-w-lg bg-[#14181D] border-l border-white/[0.10] h-full flex flex-col text-[#F1F4F9]">
        <div className="px-6 py-4 border-b border-white/[0.08] bg-[#1B2128] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
              {contact ? 'Contact Record' : signal ? 'Buying Signal' : 'Work Queue Item'}
            </p>
            <h2 className="font-display text-lg font-bold text-[#F1F4F9] truncate mt-0.5">
              {contact
                ? `${contact.firstName} ${contact.lastName}`
                : signal
                ? signal.company
                : task?.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => openDrawer(null)}
            className="p-1.5 text-[#7E8B9B] hover:text-[#F1F4F9] rounded-md cursor-pointer"
            aria-label="Close drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {contact && (
          <div className="flex-1 overflow-y-auto flex flex-col">
            <div className="px-6 border-b border-white/[0.08] flex items-center gap-6 text-xs font-medium bg-[#14181D]">
              {(['overview', 'notes', 'sequences'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`py-3 border-b-2 transition-colors capitalize cursor-pointer whitespace-nowrap ${
                    tab === t
                      ? 'border-[#FF5A36] text-[#F1F4F9]'
                      : 'border-transparent text-[#7E8B9B] hover:text-[#F1F4F9]'
                  }`}
                >
                  {t === 'notes' ? 'Activity & Notes' : t}
                </button>
              ))}
            </div>

            {tab === 'overview' && (
              <div className="p-6 space-y-5">
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <label className={labelClass}>Client Account</label>
                    <p className="font-medium text-[#F1F4F9]">{clientName(contact.clientId)}</p>
                  </div>
                  <div>
                    <label className={labelClass}>District</label>
                    <p className="font-medium text-[#F1F4F9]">{contact.district}</p>
                  </div>
                  <div>
                    <label className={labelClass}>Company</label>
                    <input
                      type="text"
                      defaultValue={contact.company}
                      onBlur={(e) => {
                        if (e.target.value !== contact.company) {
                          void updateContact(contact.id, { company: e.target.value });
                        }
                      }}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Title</label>
                    <input
                      type="text"
                      defaultValue={contact.title}
                      onBlur={(e) => {
                        if (e.target.value !== contact.title) {
                          void updateContact(contact.id, { title: e.target.value });
                        }
                      }}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Email</label>
                    <input
                      type="email"
                      defaultValue={contact.email}
                      onBlur={(e) => {
                        if (e.target.value !== contact.email) {
                          void updateContact(contact.id, { email: e.target.value });
                        }
                      }}
                      className={`${inputClass} font-mono-num text-xs`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Est. Deal Value</label>
                    <p className="font-mono-num text-sm font-semibold text-[#F1F4F9] py-1.5">
                      {formatCurrency(contact.dealValue)}
                    </p>
                  </div>
                </div>

                <div>
                  <label className={labelClass}>Pipeline Stage</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {STAGES.map((stage) => (
                      <button
                        key={stage}
                        type="button"
                        onClick={() => void updateContact(contact.id, { stage })}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-[6px] border transition-colors cursor-pointer whitespace-nowrap ${
                          contact.stage === stage
                            ? 'bg-[#FF5A36] text-white border-[#FF5A36]'
                            : 'bg-[#1B2128] text-[#7E8B9B] border-white/[0.08] hover:text-[#F1F4F9]'
                        }`}
                      >
                        {stage}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-white/[0.08] flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => void updateContact(contact.id, { verified: !contact.verified })}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[6px] border cursor-pointer transition-colors ${
                      contact.verified
                        ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                        : 'border-white/[0.08] bg-[#1B2128] text-[#7E8B9B] hover:text-[#F1F4F9]'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{contact.verified ? 'Verified Lead' : 'Mark as Verified'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void deleteContact(contact.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/10 rounded-[6px] cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Contact</span>
                  </button>
                </div>
              </div>
            )}

            {tab === 'notes' && (
              <div className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono-num text-[11px] text-[#7E8B9B]">
                    Last Activity: {contact.lastActivity}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={agentBusy}
                      onClick={() => void handleAnalyzeContact()}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FF5A36] hover:text-[#FF7454] disabled:opacity-50 cursor-pointer"
                    >
                      <Bot className="w-3.5 h-3.5" />
                      <span>{agentBusy ? 'Analyzing...' : 'Prep with Local Agent'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={scoreBusy}
                      onClick={() => void handleScoreRecord('contact')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] disabled:opacity-50 cursor-pointer"
                    >
                      <Gauge className="w-3.5 h-3.5 text-[#FF5A36]" />
                      <span>{scoreBusy ? 'Scoring...' : 'Decision Score'}</span>
                    </button>
                  </div>
                </div>
                {decisionScore && (
                  <div className="p-3.5 bg-[#1B2128] border border-white/[0.08] rounded-[6px] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-[10.5px] uppercase tracking-[0.08em] text-[#7E8B9B]">
                        {decisionScore.model} {decisionScore.fallback ? '· Fallback' : '· Live'}
                      </span>
                      <span className="font-mono-num text-[11px] uppercase px-2 py-0.5 rounded bg-[#FF5A36]/15 text-[#FF5A36]">
                        {decisionScore.priority}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <p className="text-[#7E8B9B]">Pursue Probability</p>
                        <p className="font-mono-num font-semibold text-[#F1F4F9]">
                          {Math.round(decisionScore.pursueProbability * 100)}% (conf{' '}
                          {Math.round(decisionScore.pursueConfidence * 100)}%)
                        </p>
                      </div>
                      <div>
                        <p className="text-[#7E8B9B]">Readiness</p>
                        <p className="font-mono-num font-semibold text-[#F1F4F9]">
                          {decisionScore.readinessScore.toFixed(1)} / {decisionScore.readinessMax}
                        </p>
                      </div>
                    </div>
                    {decisionScore.readinessLabel && (
                      <p className="text-[11px] text-[#7E8B9B]">{decisionScore.readinessLabel}</p>
                    )}
                  </div>
                )}

                {agentNote && (
                  <div className="p-3.5 bg-[#1B2128] border border-white/[0.08] rounded-[6px] space-y-2">
                    <p className="text-xs text-[#F1F4F9] leading-relaxed">{agentNote.summary}</p>
                    {agentNote.recommendations.length > 0 && (
                      <ul className="space-y-1 text-xs text-[#7E8B9B]">
                        {agentNote.recommendations.map((r, i) => (
                          <li key={i}>· {r}</li>
                        ))}
                      </ul>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setNotesDraft((prev) =>
                          prev ? `${prev}\n\n${agentNote.summary}` : agentNote.summary,
                        )
                      }
                      className="text-xs font-medium text-[#FF5A36] hover:text-[#FF7454] cursor-pointer"
                    >
                      Insert into Notes
                    </button>
                  </div>
                )}
                <textarea
                  rows={6}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Record call notes, buying context, or next outbound touch..."
                  className="w-full p-3 text-sm bg-[#0D0F12] text-[#F1F4F9] border border-white/[0.10] rounded-[6px] placeholder:text-[#7E8B9B] focus:outline-none focus:border-[#FF5A36]"
                />
                <button
                  type="button"
                  onClick={() => void updateContact(contact.id, { notes: notesDraft })}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer transition-colors"
                >
                  Save Notes
                </button>
              </div>
            )}

            {tab === 'sequences' && (
              <div className="p-6 space-y-3">
                <p className="text-xs text-[#7E8B9B]">
                  Sequences assigned to {clientName(contact.clientId)}
                </p>
                {sequences
                  .filter((s) => s.clientId === contact.clientId)
                  .map((seq) => (
                    <div
                      key={seq.id}
                      className="p-3.5 bg-[#1B2128] border border-white/[0.08] rounded-[6px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-[#F1F4F9]">{seq.name}</p>
                        <span className="font-mono-num text-[11px] text-[#7E8B9B]">
                          {seq.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#7E8B9B] mt-1">
                        Trigger: {seq.triggerType} · {seq.steps.length} steps
                      </p>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}

        {signal && (
          <div className="p-6 space-y-5 overflow-y-auto">
            <div>
              <p className="font-mono-num text-[11px] text-[#7E8B9B] mb-1.5">
                {signal.category} · {signal.district} · {signal.detectedLabel}
              </p>
              <h3 className="text-base font-semibold text-[#F1F4F9]">{signal.title}</h3>
              <p className="text-sm text-[#7E8B9B] mt-2 leading-relaxed">{signal.summary}</p>
            </div>

            <div className="grid grid-cols-2 gap-4 py-4 border-y border-white/[0.08] text-sm">
              <div>
                <p className={labelClass}>Client Account</p>
                <p className="font-medium text-[#F1F4F9]">{clientName(signal.clientId)}</p>
              </div>
              <div>
                <p className={labelClass}>Confidence</p>
                <p className="font-mono-num font-semibold text-[#F1F4F9]">
                  {signal.confidence}%
                </p>
              </div>
              <div>
                <p className={labelClass}>Current Status</p>
                <p className="font-medium text-[#F1F4F9]">{signal.status}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={agentBusy}
                onClick={() => void handleAnalyzeSignal()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] disabled:opacity-50 cursor-pointer"
              >
                <Bot className="w-3.5 h-3.5" />
                <span>{agentBusy ? 'Analyzing...' : 'Analyze Signal'}</span>
              </button>
              <button
                type="button"
                disabled={scoreBusy}
                onClick={() => void handleScoreRecord('signal')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] disabled:opacity-50 cursor-pointer"
              >
                <Gauge className="w-3.5 h-3.5 text-[#FF5A36]" />
                <span>{scoreBusy ? 'Scoring...' : 'Decision Score'}</span>
              </button>
              {signal.status !== 'Converted' && (
                <button
                  type="button"
                  onClick={() => void convertSignalToContact(signal)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer"
                >
                  Convert to Qualified Contact
                </button>
              )}
              {signal.status === 'New' && (
                <button
                  type="button"
                  onClick={() => void updateSignalStatus(signal.id, 'Reviewed')}
                  className="px-4 py-2 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] cursor-pointer"
                >
                  Mark Reviewed
                </button>
              )}
              {signal.status !== 'Dismissed' && (
                <button
                  type="button"
                  onClick={() => void updateSignalStatus(signal.id, 'Dismissed')}
                  className="px-4 py-2 text-xs font-medium text-[#7E8B9B] hover:text-red-400 rounded-[6px] cursor-pointer"
                >
                  Dismiss Signal
                </button>
              )}
            </div>

            {decisionScore && (
              <div className="p-4 bg-[#1B2128] border border-white/[0.08] rounded-[6px] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono-num text-[11px] uppercase tracking-[0.08em] text-[#7E8B9B]">
                    Calibrated Score · {decisionScore.model}{' '}
                    {decisionScore.fallback ? '(Fallback)' : '(Live)'}
                  </p>
                  <span className="font-mono-num text-[11px] uppercase px-2 py-0.5 rounded bg-[#FF5A36]/15 text-[#FF5A36]">
                    {decisionScore.priority}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-[#7E8B9B]">Pursue Probability</p>
                    <p className="font-mono-num font-semibold text-[#F1F4F9]">
                      {Math.round(decisionScore.pursueProbability * 100)}% (conf{' '}
                      {Math.round(decisionScore.pursueConfidence * 100)}%)
                    </p>
                  </div>
                  <div>
                    <p className="text-[#7E8B9B]">Readiness</p>
                    <p className="font-mono-num font-semibold text-[#F1F4F9]">
                      {decisionScore.readinessScore.toFixed(1)} / {decisionScore.readinessMax}
                    </p>
                  </div>
                </div>
                {decisionScore.readinessLabel && (
                  <p className="text-[11px] text-[#7E8B9B]">{decisionScore.readinessLabel}</p>
                )}
              </div>
            )}

            {agentNote && (
              <div className="p-4 bg-[#1B2128] border border-white/[0.08] rounded-[6px] space-y-2">
                <p className="font-mono-num text-[11px] uppercase tracking-[0.08em] text-[#7E8B9B]">
                  Local Agent Assessment
                </p>
                <p className="text-xs text-[#F1F4F9] leading-relaxed">{agentNote.summary}</p>
                {agentNote.recommendations.length > 0 && (
                  <ul className="space-y-1 text-xs text-[#7E8B9B] pt-1">
                    {agentNote.recommendations.map((r, i) => (
                      <li key={i}>· {r}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {task && (
          <div className="p-6 space-y-5 overflow-y-auto">
            <div>
              <p className="font-mono-num text-[11px] text-[#7E8B9B] mb-1.5">
                {task.category} · Priority: {task.priority} · {task.dueLabel}
              </p>
              <h3 className="text-base font-semibold text-[#F1F4F9]">{task.title}</h3>
              <p className="text-sm text-[#7E8B9B] mt-2 leading-relaxed">{task.description}</p>
            </div>

            <div className="grid grid-cols-2 gap-4 py-4 border-y border-white/[0.08] text-sm">
              <div>
                <p className={labelClass}>Assigned Client</p>
                <p className="font-medium text-[#F1F4F9]">{clientName(task.clientId)}</p>
              </div>
              <div>
                <p className={labelClass}>Queue Status</p>
                <p className="font-medium text-[#F1F4F9]">{task.status}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {task.requiresApproval && task.status !== 'Approved' && (
                <button
                  type="button"
                  onClick={() => void updateTaskStatus(task.id, 'Approved')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer"
                >
                  Approve Queue Item
                </button>
              )}
              {task.status !== 'Completed' ? (
                <button
                  type="button"
                  onClick={() => void updateTaskStatus(task.id, 'Completed')}
                  className="px-4 py-2 text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-[6px] hover:bg-emerald-500/15 cursor-pointer"
                >
                  Mark Completed
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void updateTaskStatus(task.id, 'Pending')}
                  className="px-4 py-2 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] cursor-pointer"
                >
                  Reopen Task
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  navigate(task.targetRoute as any);
                  openDrawer(null);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] cursor-pointer"
              >
                <span>Open Target View</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
