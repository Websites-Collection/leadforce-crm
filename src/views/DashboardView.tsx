import { useState } from 'react';
import { ArrowRight, Bot, Check, RefreshCw } from 'lucide-react';
import { useCrm } from '../context/CrmContext';
import { computeDashboardCounts } from '../lib/crmMetrics';
import { formatCurrency } from '../lib/validation';

interface DashboardViewProps {
  onOpenNewModal: (kind: 'contact' | 'signal' | 'task' | 'client') => void;
}

export function DashboardView({ onOpenNewModal }: DashboardViewProps) {
  const {
    loadingData,
    clients,
    signals,
    contacts,
    tasks,
    appointments,
    integrations,
    integrationsCheckedAt,
    neonSummary,
    syncNeonLeads,
    navigate,
    openDrawer,
    updateTaskStatus,
    refreshIntegrationHealth,
    runLocalAgent,
  } = useCrm();

  const [agentBusy, setAgentBusy] = useState(false);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [agentBriefing, setAgentBriefing] = useState<{
    summary: string;
    recommendations: string[];
    generatedAt: string;
    provider?: string;
    model?: string;
    api?: string;
    interactionId?: string;
    fallback?: boolean;
  } | null>(null);

  const handleRunBriefing = async () => {
    setAgentBusy(true);
    setAgentError(null);
    try {
      const result = await runLocalAgent('briefing', {
        clients: clients.map((c) => ({
          name: c.name,
          company: c.company,
          pipelineValue: c.pipelineValue,
          replyRate: c.replyRate,
        })),
        openTasks: tasks
          .filter((t) => t.status !== 'Completed')
          .map((t) => ({ title: t.title, priority: t.priority, status: t.status })),
        newSignals: signals
          .filter((s) => s.status === 'New' || s.status === 'Reviewed')
          .map((s) => ({ company: s.company, title: s.title, confidence: s.confidence })),
        activeContacts: contacts.length,
      });
      setAgentBriefing(result);
    } catch (err) {
      setAgentError(err instanceof Error ? err.message : 'Unable to run Local Agent.');
    } finally {
      setAgentBusy(false);
    }
  };

  const {
    activeSignalsCount,
    qualifiedLeadsCount,
    bookingsCount,
    verifiedLeadsCount,
    newSignalsCount,
  } = computeDashboardCounts(signals, contacts, appointments);

  const clientName = (clientId: string) =>
    clients.find((c) => c.id === clientId)?.name || 'Agency Operations';

  const openQueueTasks = tasks.filter((t) => t.status !== 'Completed');
  const displayQueue = openQueueTasks.length > 0 ? openQueueTasks : tasks.slice(0, 4);

  if (loadingData && clients.length === 0) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 bg-[#14181D] border border-white/[0.08] rounded-[8px] animate-pulse"
            />
          ))}
        </div>
        <div className="h-56 bg-[#14181D] border border-white/[0.08] rounded-[8px] animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-white/[0.08] pb-5 flex flex-wrap justify-between items-end gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[2.05rem] font-bold tracking-[-0.03em] leading-[1.1] text-[#F1F4F9]">
            Daily Operations
          </h1>
          <p className="text-[13.5px] text-[#7E8B9B] mt-1.5">
            Live outbound pipeline command across active client campaigns and signal queues
          </p>
        </div>
        <span className="font-mono-num text-[11px] uppercase tracking-[0.08em] text-[#7E8B9B]">
          {clients.filter((c) => c.status === 'Active').length} active accounts
        </span>
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => navigate('signals')}
          className="text-left bg-[#14181D] border border-white/[0.08] rounded-[8px] p-5 hover:border-white/[0.16] hover:bg-[#1B2128]/50 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
              Signals
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-[#7E8B9B]" />
          </div>
          <p className="font-mono-num text-3xl font-semibold text-[#F1F4F9] mt-2.5">
            {activeSignalsCount}
          </p>
          <p className="text-xs text-[#7E8B9B] mt-1.5">
            {signals.length} total tracked · {newSignalsCount} new
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('contacts')}
          className="text-left bg-[#14181D] border border-white/[0.08] rounded-[8px] p-5 hover:border-white/[0.16] hover:bg-[#1B2128]/50 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
              Leads
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-[#7E8B9B]" />
          </div>
          <p className="font-mono-num text-3xl font-semibold text-[#F1F4F9] mt-2.5">
            {neonSummary.configured && neonSummary.totalLeads > contacts.length
              ? neonSummary.totalLeads.toLocaleString('en-US')
              : qualifiedLeadsCount}
          </p>
          <p className="text-xs text-[#7E8B9B] mt-1.5">
            {neonSummary.configured
              ? `${neonSummary.verifiedLeads.toLocaleString('en-US')} verified in Neon · ${neonSummary.districts.length} districts`
              : `${verifiedLeadsCount} verified · ${contacts.length} in pipeline`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('appointments')}
          className="text-left bg-[#14181D] border border-white/[0.08] rounded-[8px] p-5 hover:border-white/[0.16] hover:bg-[#1B2128]/50 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
              Bookings
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-[#7E8B9B]" />
          </div>
          <p className="font-mono-num text-3xl font-semibold text-[#F1F4F9] mt-2.5">
            {bookingsCount}
          </p>
          <p className="text-xs text-[#7E8B9B] mt-1.5">
            Confirmed meetings · {appointments.length} scheduled
          </p>
        </button>
      </section>

      {/* Client Performance */}
      <section className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[#F1F4F9]">Client Performance</h2>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void syncNeonLeads()}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#7E8B9B] hover:text-[#F1F4F9] cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Sync Neon</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenNewModal('client')}
              className="text-xs font-semibold text-[#FF5A36] hover:text-[#FF7454] cursor-pointer transition-colors"
            >
              + Add Client
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#1B2128] font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
                <th className="py-3.5 px-6 font-medium">Client</th>
                <th className="py-3.5 px-4 font-medium">District</th>
                <th className="py-3.5 px-4 text-right font-medium">Leads</th>
                <th className="py-3.5 px-4 text-right font-medium">Bookings</th>
                <th className="py-3.5 px-4 text-right font-medium">Reply Rate</th>
                <th className="py-3.5 px-6 text-right font-medium">Pipeline</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-sm">
              {clients.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-6 text-center">
                    <p className="text-sm font-medium text-[#F1F4F9]">No client accounts yet</p>
                    <p className="text-xs text-[#7E8B9B] mt-1">
                      Add your first real client account to track pipeline, leads, and bookings.
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenNewModal('client')}
                      className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer transition-colors"
                    >
                      + Add Client Account
                    </button>
                  </td>
                </tr>
              ) : (
                clients.map((client) => {
                const clientLeads = contacts.filter((c) => c.clientId === client.id);
                const clientBookings = appointments.filter(
                  (a) => a.clientId === client.id && a.status !== 'Cancelled',
                ).length;

                return (
                  <tr
                    key={client.id}
                    onClick={() => navigate('client-detail', client.id)}
                    className="hover:bg-[#1B2128]/60 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-6">
                      <div className="flex items-center gap-3">
                        {client.avatarUrl ? (
                          <img
                            src={client.avatarUrl}
                            alt={client.name}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-full object-cover border border-white/[0.12] shrink-0"
                          />
                        ) : (
                          <span className="w-8 h-8 rounded-full bg-[#1B2128] border border-white/[0.12] text-xs font-semibold text-[#F1F4F9] flex items-center justify-center shrink-0">
                            {client.name.charAt(0)}
                          </span>
                        )}
                        <div>
                          <p className="font-medium text-[#F1F4F9]">{client.name}</p>
                          <p className="text-xs text-[#7E8B9B]">
                            {client.company} · {client.status}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#7E8B9B]">{client.district}</td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-[#F1F4F9]">
                      {clientLeads.length}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-[#F1F4F9]">
                      {clientBookings} / {client.targetBookings}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-[#7E8B9B]">
                      {client.replyRate.toFixed(1)}%
                    </td>
                    <td className="py-3.5 px-6 text-right font-mono-num font-medium text-[#F1F4F9]">
                      {formatCurrency(client.pipelineValue)}
                    </td>
                  </tr>
                );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Today's Work Queue */}
        <section className="lg:col-span-2 bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
          <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-[#F1F4F9]">
                Today&apos;s Work Queue
              </h2>
              <p className="text-xs text-[#7E8B9B] mt-0.5">
                {openQueueTasks.length} open actions across client campaigns
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenNewModal('task')}
                className="text-xs font-semibold text-[#FF5A36] hover:text-[#FF7454] cursor-pointer"
              >
                + Add Task
              </button>
              <button
                type="button"
                onClick={() => navigate('daily-tasks')}
                className="text-xs font-medium text-[#7E8B9B] hover:text-[#F1F4F9] cursor-pointer"
              >
                View All
              </button>
            </div>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {displayQueue.length === 0 ? (
              <div className="p-8 text-center">
                <p className="font-mono-num text-xs uppercase tracking-[0.06em] text-[#7E8B9B]">
                  No items in Today&apos;s Work Queue
                </p>
              </div>
            ) : (
              displayQueue.map((task) => {
                const isDone = task.status === 'Completed' || task.status === 'Approved';
                return (
                  <div
                    key={task.id}
                    className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-[#1B2128]/50 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => openDrawer({ kind: 'task', id: task.id })}
                      className="min-w-0 text-left flex-1 cursor-pointer"
                    >
                      <p
                        className={`text-sm font-medium truncate ${
                          isDone ? 'line-through text-[#7E8B9B]' : 'text-[#F1F4F9]'
                        }`}
                      >
                        {task.title}
                      </p>
                      <p className="text-xs text-[#7E8B9B] mt-0.5 truncate">
                        {clientName(task.clientId)} · {task.category} · {task.priority} priority ·{' '}
                        {task.status}
                      </p>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      {task.requiresApproval && task.status !== 'Approved' && task.status !== 'Completed' && (
                        <button
                          type="button"
                          onClick={() => void updateTaskStatus(task.id, 'Approved')}
                          className="px-3 py-1 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Approve
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void updateTaskStatus(
                            task.id,
                            task.status === 'Completed' ? 'Pending' : 'Completed',
                          )
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border rounded-[6px] transition-colors cursor-pointer whitespace-nowrap ${
                          task.status === 'Completed'
                            ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                            : 'border-white/[0.08] bg-[#1B2128] text-[#7E8B9B] hover:text-[#F1F4F9]'
                        }`}
                      >
                        <Check className="w-3 h-3" />
                        <span>{task.status === 'Completed' ? 'Done' : 'Complete'}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Integration Status & Local Agent */}
        <div className="space-y-6">
          <section className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-[#FF5A36]" />
                <h2 className="font-display text-sm font-bold text-[#F1F4F9]">Local Agent</h2>
              </div>
              <button
                type="button"
                disabled={agentBusy}
                onClick={() => void handleRunBriefing()}
                className="px-3 py-1 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] disabled:opacity-50 cursor-pointer whitespace-nowrap transition-colors"
              >
                {agentBusy ? 'Running...' : 'Run Briefing'}
              </button>
            </div>
            <div className="p-5">
              {agentError && <p className="text-xs text-red-400 mb-3">{agentError}</p>}
              {!agentBriefing ? (
                <p className="text-xs text-[#7E8B9B] leading-relaxed">
                  Analyze live client pipelines, open buying signals, and today&apos;s work queue
                  to prioritize the next agency actions.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono-num uppercase tracking-[0.08em] text-[#7E8B9B]">
                    <span className="truncate">
                      {agentBriefing.model || 'gemini-4-hydrogen'} ·{' '}
                      {agentBriefing.api || 'interactions-v1'}
                    </span>
                    <span className={agentBriefing.fallback ? 'text-amber-400 shrink-0' : 'text-emerald-400 shrink-0'}>
                      {agentBriefing.fallback
                        ? 'Local Fallback'
                        : agentBriefing.provider === 'ollama'
                        ? 'Live Ollama Cloud'
                        : agentBriefing.provider === 'workers-ai'
                        ? 'Live Workers AI'
                        : agentBriefing.provider === 'hermes'
                        ? 'Live Hermes AI'
                        : 'Live Gemini'}
                    </span>
                  </div>
                  <p className="text-sm text-[#F1F4F9] leading-relaxed">{agentBriefing.summary}</p>
                  {agentBriefing.recommendations.length > 0 && (
                    <ul className="space-y-1.5 pt-2 border-t border-white/[0.08] text-xs text-[#7E8B9B]">
                      {agentBriefing.recommendations.map((rec, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="font-mono-num text-[#FF5A36]">{idx + 1}.</span>
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </section>

          <section className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
              <div>
                <h2 className="font-display text-sm font-bold text-[#F1F4F9]">
                  Integration Status
                </h2>
                <p className="font-mono-num text-[10.5px] text-[#7E8B9B] mt-0.5">
                  {integrationsCheckedAt
                    ? `Checked ${new Date(integrationsCheckedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : 'Checking endpoints'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void refreshIntegrationHealth()}
                className="p-1.5 text-[#7E8B9B] hover:text-[#F1F4F9] rounded-md hover:bg-[#1B2128] cursor-pointer transition-colors"
                title="Refresh integration health"
                aria-label="Refresh integration health"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {integrations.map((item) => (
                <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F1F4F9]">{item.name}</p>
                    <p className="text-xs text-[#7E8B9B] truncate">{item.role}</p>
                  </div>
                  <span
                    className={`font-mono-num text-[11px] font-medium shrink-0 ${
                      item.state === 'Connected'
                        ? 'text-emerald-400'
                        : item.state === 'Error'
                        ? 'text-red-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {item.state}
                  </span>
                </div>
              ))}
            </div>

            <div className="px-5 py-3 border-t border-white/[0.08] bg-[#1B2128]">
              <button
                type="button"
                onClick={() => navigate('settings')}
                className="text-xs font-semibold text-[#FF5A36] hover:text-[#FF7454] cursor-pointer"
              >
                Configure endpoints in Settings →
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
