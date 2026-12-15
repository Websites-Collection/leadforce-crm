import { ResearchDesk } from '../components/DistrictFlow';
import { useMemo, useState } from 'react';
import { Activity, Plus, Search } from 'lucide-react';
import { useCrm } from '../context/CrmContext';
import type { SignalStatus } from '../types/crm';

interface SignalsViewProps {
  onOpenNewSignal: () => void;
}

export function SignalsView({ onOpenNewSignal }: SignalsViewProps) {
  const { signals, clients, updateSignalStatus, queueSignalResearch, openDrawer } = useCrm();
  const [statusFilter, setStatusFilter] = useState<'ALL' | SignalStatus>('ALL');
  const [search, setSearch] = useState('');

  const clientName = (id: string) => clients.find((c) => c.id === id)?.name || 'Unassigned';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return signals.filter((s) => {
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.company.toLowerCase().includes(q) ||
        s.district.toLowerCase().includes(q)
      );
    });
  }, [signals, statusFilter, search]);

  return (
    <div className="space-y-6">
      <div className="border-b border-white/[0.08] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[2.05rem] font-bold tracking-[-0.03em] leading-[1.1] text-[#F1F4F9]">
            Buying Signals
          </h1>
          <p className="text-[13.5px] text-[#7E8B9B] mt-1.5">
            Real-time hiring, funding, tech stack, and leadership triggers across target accounts
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNewSignal}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer whitespace-nowrap transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Log Signal</span>
        </button>
      </div>

      <ResearchDesk />
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#14181D] border border-white/[0.08] rounded-[8px] px-4 py-2.5">
        <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#7E8B9B] shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search signals by company, headline, or district..."
            className="w-full bg-transparent text-sm text-[#F1F4F9] placeholder:text-[#7E8B9B] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#0D0F12] border border-white/[0.08] rounded-[6px]">
          {(['ALL', 'New', 'Reviewed', 'Converted', 'Dismissed'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 text-xs font-medium rounded-[4px] cursor-pointer transition-colors ${
                statusFilter === st
                  ? 'bg-[#1B2128] text-[#F1F4F9] border border-white/[0.08]'
                  : 'text-[#7E8B9B] hover:text-[#F1F4F9] border border-transparent'
              }`}
            >
              {st === 'ALL' ? 'All' : st}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#1B2128] font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
                <th className="py-3.5 pl-5 pr-3 font-medium">Signal & Company</th>
                <th className="py-3.5 px-3 font-medium">Client</th>
                <th className="py-3.5 px-3 font-medium">District</th>
                <th className="py-3.5 px-3 text-right font-medium">Confidence</th>
                <th className="py-3.5 px-3 font-medium">Status</th>
                <th className="py-3.5 pl-3 pr-5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-[13px]">
              {filtered.map((sig) => (
                <tr key={sig.id} className="hover:bg-[#1B2128]/60 transition-colors">
                  <td className="py-3.5 pl-5 pr-3 max-w-[340px]">
                    <button
                      type="button"
                      onClick={() => openDrawer({ kind: 'signal', id: sig.id })}
                      className="text-left cursor-pointer"
                    >
                      <p className="font-medium text-[#F1F4F9] hover:text-[#FF5A36] transition-colors">
                        {sig.title}
                      </p>
                      <p className="text-xs text-[#7E8B9B] mt-0.5">
                        {sig.company} · {sig.category} · {sig.detectedLabel}
                      </p>
                    </button>
                  </td>
                  <td className="py-3.5 px-3 text-xs text-[#7E8B9B] whitespace-nowrap">
                    {clientName(sig.clientId)}
                  </td>
                  <td className="py-3.5 px-3 text-xs text-[#7E8B9B]">
                    <span className="block max-w-[140px] truncate" title={sig.district}>
                      {sig.district}
                    </span>
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono-num font-medium text-[#F1F4F9]">
                    {sig.confidence}%
                  </td>
                  <td className="py-3.5 px-3 text-xs font-medium text-[#F1F4F9] whitespace-nowrap">
                    {sig.status}
                  </td>
                  <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap space-x-2">
                    {sig.status !== 'Converted' && (
                      <button
                        type="button"
                        onClick={() => void queueSignalResearch(sig)}
                        className="px-2.5 py-1 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer transition-colors"
                      >
                        Queue research
                      </button>
                    )}
                    {sig.status === 'New' && (
                      <button
                        type="button"
                        onClick={() => void updateSignalStatus(sig.id, 'Reviewed')}
                        className="px-2.5 py-1 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] cursor-pointer transition-colors"
                      >
                        Review
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filtered.length === 0 && (
          <div className="py-16 px-6 flex flex-col items-center justify-center gap-3">
            <div className="w-[42px] h-[42px] border border-dashed border-white/[0.16] rounded-full flex items-center justify-center text-[#7E8B9B]">
              <Activity className="w-5 h-5" />
            </div>
            <p className="font-mono-num text-xs uppercase tracking-[0.06em] text-[#7E8B9B]">
              No buying signals match your filter
            </p>
          </div>
        )}

        <div className="px-6 py-3 border-t border-white/[0.08] bg-[#1B2128] font-mono-num text-[10.5px] uppercase tracking-[0.06em] text-[#7E8B9B] flex justify-between">
          <span>
            Showing {filtered.length} of {signals.length} signals
          </span>
          <span>Signal Intelligence Feed</span>
        </div>
      </div>
    </div>
  );
}
