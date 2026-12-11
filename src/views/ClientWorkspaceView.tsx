import { useCrm } from '../context/CrmContext';
import { formatCurrency } from '../lib/validation';
import { ContactsView } from './ContactsView';
import type { ClientStatus } from '../types/crm';

interface ClientWorkspaceViewProps {
  clientId: string;
  onOpenNewContact: () => void;
}

export function ClientWorkspaceView({ clientId, onOpenNewContact }: ClientWorkspaceViewProps) {
  const {
    clients,
    signals,
    sequences,
    appointments,
    updateClientStatus,
    navigate,
    openDrawer,
  } = useCrm();

  const client = clients.find((c) => c.id === clientId);
  if (!client) {
    return (
      <div className="bg-[#14181D] border border-white/[0.08] rounded-[8px] p-6">
        <p className="text-sm text-[#7E8B9B]">Select a client account from the sidebar.</p>
      </div>
    );
  }

  const clientSignals = signals.filter((s) => s.clientId === client.id);
  const clientSequences = sequences.filter((s) => s.clientId === client.id);
  const clientMeetings = appointments.filter((a) => a.clientId === client.id);

  return (
    <div className="space-y-6">
      <div className="bg-[#14181D] border border-white/[0.08] rounded-[8px] p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {client.avatarUrl ? (
            <img
              src={client.avatarUrl}
              alt={client.name}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full object-cover border border-white/[0.14]"
            />
          ) : (
            <span className="w-12 h-12 rounded-full bg-[#1B2128] border border-white/[0.14] flex items-center justify-center font-semibold text-[#F1F4F9]">
              {client.name.charAt(0)}
            </span>
          )}
          <div>
            <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-[#F1F4F9]">
              {client.name}
            </h1>
            <p className="text-xs text-[#7E8B9B] mt-1">
              {client.role} · {client.company} · {client.district}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-5">
          <div className="text-right">
            <p className="font-mono-num text-[10.5px] uppercase tracking-[0.08em] text-[#7E8B9B]">
              Retainer
            </p>
            <p className="font-mono-num text-sm font-semibold text-[#F1F4F9] mt-0.5">
              {formatCurrency(client.retainerMonthly)}/mo
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono-num text-[10.5px] uppercase tracking-[0.08em] text-[#7E8B9B]">
              Pipeline
            </p>
            <p className="font-mono-num text-sm font-semibold text-[#F1F4F9] mt-0.5">
              {formatCurrency(client.pipelineValue)}
            </p>
          </div>
          <select
            value={client.status}
            onChange={(e) => void updateClientStatus(client.id, e.target.value as ClientStatus)}
            className="text-xs border border-white/[0.10] rounded-[6px] px-2.5 py-1.5 bg-[#1B2128] text-[#F1F4F9] focus:outline-none focus:border-[#FF5A36]"
          >
            <option value="Active">Active</option>
            <option value="Onboarding">Onboarding</option>
            <option value="Paused">Paused</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#1B2128] flex items-center justify-between">
            <h2 className="font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
              Active Signals ({clientSignals.length})
            </h2>
            <button
              type="button"
              onClick={() => navigate('signals')}
              className="text-xs font-semibold text-[#FF5A36] hover:text-[#FF7454] cursor-pointer"
            >
              All Signals
            </button>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {clientSignals.length === 0 ? (
              <p className="p-5 text-xs text-[#7E8B9B]">No signals detected for this account.</p>
            ) : (
              clientSignals.map((sig) => (
                <button
                  key={sig.id}
                  type="button"
                  onClick={() => openDrawer({ kind: 'signal', id: sig.id })}
                  className="w-full px-5 py-3.5 text-left hover:bg-[#1B2128]/60 flex items-center justify-between gap-4 cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F1F4F9] truncate">{sig.title}</p>
                    <p className="text-xs text-[#7E8B9B] mt-0.5">
                      {sig.company} · {sig.category} · {sig.status}
                    </p>
                  </div>
                  <span className="font-mono-num text-xs font-semibold text-[#F1F4F9] shrink-0">
                    {sig.confidence}%
                  </span>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#1B2128] flex items-center justify-between">
            <h2 className="font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
              Sequences & Meetings ({clientSequences.length} · {clientMeetings.length})
            </h2>
            <button
              type="button"
              onClick={() => navigate('sequences')}
              className="text-xs font-semibold text-[#FF5A36] hover:text-[#FF7454] cursor-pointer"
            >
              Manage Sequences
            </button>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {clientSequences.map((seq) => (
              <div key={seq.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-[#F1F4F9]">{seq.name}</p>
                  <p className="text-xs text-[#7E8B9B]">
                    {seq.enrolledCount} enrolled · {seq.replyRate}% reply rate
                  </p>
                </div>
                <span className="font-mono-num text-xs font-medium text-[#F1F4F9]">
                  {seq.status}
                </span>
              </div>
            ))}
            {clientMeetings.map((apt) => (
              <div key={apt.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-[#F1F4F9]">
                    {apt.prospectName} · {apt.company}
                  </p>
                  <p className="text-xs text-[#7E8B9B]">
                    {apt.meetingType} · {apt.scheduledFor}
                  </p>
                </div>
                <span className="font-mono-num text-xs font-medium text-emerald-400">
                  {apt.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <ContactsView scopedClientId={client.id} onOpenNewContact={onOpenNewContact} />
    </div>
  );
}
