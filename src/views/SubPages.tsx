import { Coverage } from '../components/DistrictFlow';
import React, { useEffect, useMemo, useState } from 'react';
import { Bot, Download, MapPin, RefreshCw, Send } from 'lucide-react';
import { useCrm } from '../context/CrmContext';
import { aggregateDistricts } from '../lib/crmMetrics';
import { formatCurrency } from '../lib/validation';
import type { AppointmentStatus, ExpenseCategory } from '../types/crm';

const INPUT_CLASS =
  'w-full px-3 py-1.5 text-sm bg-[#0D0F12] text-[#F1F4F9] border border-white/[0.10] rounded-[6px] placeholder:text-[#7E8B9B] focus:outline-none focus:border-[#FF5A36]';
const LABEL_CLASS =
  'block font-mono-num text-[10.5px] uppercase tracking-[0.08em] text-[#7E8B9B] mb-1.5';

export function DistrictsView() {
  const { signals, contacts, clients } = useCrm();

  const districts = useMemo(
    () => aggregateDistricts(clients, signals, contacts),
    [clients, signals, contacts],
  );

  return (
    <div className="space-y-6">
      <div className="border-b border-white/[0.08] pb-5 flex flex-wrap justify-between items-end gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[2.1rem] font-bold tracking-[-0.03em] leading-[1.1] text-[#F1F4F9]">
            Districts & Territories
          </h1>
          <p className="text-[13.5px] text-[#7E8B9B] mt-1.5">
            Regional territory distribution across active outbound signals and qualified pipeline
          </p>
        </div>
      </div>

      <Coverage />
      <div className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden flex flex-col">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#1B2128] font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
                <th className="py-3.5 px-6 font-medium w-[40%]">District</th>
                <th className="py-3.5 px-6 text-right font-medium">Signals</th>
                <th className="py-3.5 px-6 text-right font-medium">Contacts</th>
                <th className="py-3.5 px-6 text-right font-medium">Pipeline Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-sm">
              {districts.map((d) => (
                <tr key={d.name} className="hover:bg-[#1B2128]/60 transition-colors">
                  <td className="py-3.5 px-6 font-medium text-[#F1F4F9]">{d.name}</td>
                  <td className="py-3.5 px-6 text-right font-mono-num text-[#7E8B9B]">
                    {d.signalCount}
                  </td>
                  <td className="py-3.5 px-6 text-right font-mono-num text-[#7E8B9B]">
                    {d.contactCount}
                  </td>
                  <td className="py-3.5 px-6 text-right font-mono-num font-medium text-[#F1F4F9]">
                    {formatCurrency(d.pipeline)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {districts.length === 0 && (
          <div className="h-[340px] flex flex-col items-center justify-center gap-3 text-[#7E8B9B]">
            <div className="w-[42px] h-[42px] border border-dashed border-white/[0.16] rounded-full flex items-center justify-center text-[#7E8B9B]">
              <MapPin className="w-5 h-5" />
            </div>
            <p className="font-mono-num text-xs uppercase tracking-[0.05em]">
              NO TERRITORY DATA AVAILABLE
            </p>
          </div>
        )}

        <div className="px-6 py-3 border-t border-white/[0.08] bg-[#1B2128] font-mono-num text-[10.5px] uppercase tracking-[0.06em] text-[#7E8B9B] flex flex-wrap justify-between gap-2">
          <span>
            SHOWING {districts.length} OF {districts.length} TOTAL DISTRICTS
          </span>
          <span>DATA SOURCE: LOCAL PIPELINE ENGINE</span>
        </div>
      </div>
    </div>
  );
}

export function InboxView() {
  const { inquiries, clients, updateInquiry, runLocalAgent } = useCrm();
  const [selectedId, setSelectedId] = useState<string | null>(inquiries[0]?.id || null);
  const active = inquiries.find((i) => i.id === selectedId) || inquiries[0] || null;
  const [draft, setDraft] = useState(active?.replyDraft || '');
  const [drafting, setDrafting] = useState(false);

  useEffect(() => {
    if (active) {
      setDraft(active.replyDraft);
    }
  }, [active?.id, active?.replyDraft]);

  const clientName = (id: string) => clients.find((c) => c.id === id)?.name || 'Client';

  return (
    <div className="space-y-6">
      <div className="border-b border-white/[0.08] pb-5">
        <h1 className="font-display text-2xl sm:text-[2.05rem] font-bold tracking-[-0.03em] leading-[1.1] text-[#F1F4F9]">
          Campaign Inbox
        </h1>
        <p className="text-[13.5px] text-[#7E8B9B] mt-1.5">
          Triage prospect replies and dispatch client-approved responses
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-[#14181D] border border-white/[0.08] rounded-[8px] divide-y divide-white/[0.06] overflow-hidden">
          {inquiries.length === 0 ? (
            <p className="p-6 text-sm text-[#7E8B9B]">No prospect replies in inbox.</p>
          ) : (
            inquiries.map((inq) => (
              <button
                key={inq.id}
                type="button"
                onClick={() => {
                  setSelectedId(inq.id);
                  setDraft(inq.replyDraft);
                }}
                className={`w-full text-left p-4 transition-colors cursor-pointer ${
                  active?.id === inq.id ? 'bg-[rgba(255,90,54,0.10)]' : 'hover:bg-[#1B2128]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-[#F1F4F9]">{inq.contactName}</p>
                  <span className="font-mono-num text-[11px] font-medium text-[#7E8B9B]">
                    {inq.status}
                  </span>
                </div>
                <p className="text-xs text-[#7E8B9B] mt-0.5 truncate">{inq.subject}</p>
                <p className="font-mono-num text-[11px] text-[#7E8B9B] mt-1">
                  {inq.company} · {clientName(inq.clientId)} · {inq.receivedLabel}
                </p>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-2 bg-[#14181D] border border-white/[0.08] rounded-[8px] p-6">
          {!active ? (
            <p className="text-sm text-[#7E8B9B]">Select an inquiry thread to respond.</p>
          ) : (
            <div className="space-y-4">
              <div className="pb-4 border-b border-white/[0.08] flex items-center justify-between">
                <div>
                  <h2 className="font-display text-base font-bold text-[#F1F4F9]">
                    {active.subject}
                  </h2>
                  <p className="text-xs text-[#7E8B9B] mt-0.5">
                    From {active.contactName} ({active.contactEmail}) · {active.company}
                  </p>
                </div>
                <span className="font-mono-num text-xs font-medium text-[#F1F4F9]">
                  {active.status}
                </span>
              </div>

              <div className="p-4 bg-[#1B2128] border border-white/[0.08] rounded-[6px] text-sm text-[#F1F4F9] leading-relaxed">
                {active.snippet}
              </div>

              <div>
                <label className={LABEL_CLASS}>Operator Reply Draft</label>
                <textarea
                  rows={4}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  className="w-full p-3 text-sm bg-[#0D0F12] text-[#F1F4F9] border border-white/[0.10] rounded-[6px] focus:outline-none focus:border-[#FF5A36]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={drafting}
                  onClick={async () => {
                    setDrafting(true);
                    try {
                      const res = await runLocalAgent('draft-reply', {
                        prospect: active.contactName,
                        company: active.company,
                        client: clientName(active.clientId),
                        subject: active.subject,
                        inboundMessage: active.snippet,
                      });
                      if (res.summary) setDraft(res.summary);
                    } catch {
                      // Error surfaced via banner
                    } finally {
                      setDrafting(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] disabled:opacity-50 cursor-pointer transition-colors"
                >
                  <Bot className="w-3.5 h-3.5 text-[#FF5A36]" />
                  <span>{drafting ? 'Drafting...' : 'Draft with Local Agent'}</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void updateInquiry(active.id, { status: 'Booked', replyDraft: draft })
                    }
                    className="px-3.5 py-2 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] cursor-pointer transition-colors"
                  >
                    Mark Booked
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void updateInquiry(active.id, { status: 'Replied', replyDraft: draft })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Reply</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function LandingPagesView() {
  const { landingPages, clients, toggleLandingPageStatus, createLandingPage } = useCrm();
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');

  const clientName = (id: string) => clients.find((c) => c.id === id)?.name || 'Client';

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clients[0] || !title.trim() || !slug.trim()) return;
    await createLandingPage({ clientId: clients[0].id, title, slug });
    setTitle('');
    setSlug('');
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-white/[0.08] pb-5">
        <h1 className="font-display text-2xl sm:text-[2.05rem] font-bold tracking-[-0.03em] leading-[1.1] text-[#F1F4F9]">
          Landing Pages
        </h1>
        <p className="text-[13.5px] text-[#7E8B9B] mt-1.5">
          Client outbound conversion briefs and route performance
        </p>
      </div>

      <form
        onSubmit={(e) => void handleCreate(e)}
        className="bg-[#14181D] border border-white/[0.08] rounded-[8px] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
      >
        <div>
          <label className={LABEL_CLASS}>Page Title</label>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Enterprise Benchmark Report"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Path Slug</label>
          <input
            required
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="/client/q1-benchmark"
            className={`${INPUT_CLASS} font-mono-num`}
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer transition-colors"
        >
          Create Landing Page
        </button>
      </form>

      <div className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-white/[0.08] bg-[#1B2128] font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
              <th className="py-3.5 px-6 font-medium">Page & Slug</th>
              <th className="py-3.5 px-4 font-medium">Client</th>
              <th className="py-3.5 px-4 text-right font-medium">Visitors</th>
              <th className="py-3.5 px-4 text-right font-medium">Conversions</th>
              <th className="py-3.5 px-6 text-right font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06] text-sm">
            {landingPages.map((lp) => (
              <tr key={lp.id} className="hover:bg-[#1B2128]/60 transition-colors">
                <td className="py-3.5 px-6">
                  <p className="font-medium text-[#F1F4F9]">{lp.title}</p>
                  <p className="font-mono-num text-xs text-[#7E8B9B]">{lp.slug}</p>
                </td>
                <td className="py-3.5 px-4 text-xs text-[#7E8B9B]">{clientName(lp.clientId)}</td>
                <td className="py-3.5 px-4 text-right font-mono-num text-[#7E8B9B]">
                  {lp.visitors}
                </td>
                <td className="py-3.5 px-4 text-right font-mono-num text-[#F1F4F9] font-medium">
                  {lp.conversions}
                </td>
                <td className="py-3.5 px-6 text-right">
                  <button
                    type="button"
                    onClick={() =>
                      void toggleLandingPageStatus(
                        lp.id,
                        lp.status === 'Live' ? 'Paused' : 'Live',
                      )
                    }
                    className="px-2.5 py-1 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] cursor-pointer transition-colors"
                  >
                    {lp.status}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AppointmentsView() {
  const { appointments, clients, updateAppointmentStatus } = useCrm();
  const clientName = (id: string) => clients.find((c) => c.id === id)?.name || 'Client';

  return (
    <div className="space-y-6">
      <div className="border-b border-white/[0.08] pb-5">
        <h1 className="font-display text-2xl sm:text-[2.05rem] font-bold tracking-[-0.03em] leading-[1.1] text-[#F1F4F9]">
          Appointments
        </h1>
        <p className="text-[13.5px] text-[#7E8B9B] mt-1.5">
          Confirmed discovery and executive review calls across client calendars
        </p>
      </div>

      <div className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-white/[0.08] bg-[#1B2128] font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
              <th className="py-3.5 px-6 font-medium">Prospect & Company</th>
              <th className="py-3.5 px-4 font-medium">Client</th>
              <th className="py-3.5 px-4 font-medium">Type</th>
              <th className="py-3.5 px-4 font-medium">Scheduled</th>
              <th className="py-3.5 px-6 text-right font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06] text-sm">
            {appointments.map((apt) => (
              <tr key={apt.id} className="hover:bg-[#1B2128]/60 transition-colors">
                <td className="py-3.5 px-6">
                  <p className="font-medium text-[#F1F4F9]">{apt.prospectName}</p>
                  <p className="text-xs text-[#7E8B9B]">{apt.company}</p>
                </td>
                <td className="py-3.5 px-4 text-xs text-[#7E8B9B]">{clientName(apt.clientId)}</td>
                <td className="py-3.5 px-4 text-xs text-[#7E8B9B]">{apt.meetingType}</td>
                <td className="py-3.5 px-4 font-mono-num text-xs text-[#7E8B9B]">
                  {apt.scheduledFor}
                </td>
                <td className="py-3.5 px-6 text-right">
                  {apt.status === 'Cancelled' ? (
                    <span className="font-mono-num text-xs text-red-400 font-medium">Cancelled</span>
                  ) : (
                    <select
                      value={apt.status}
                      onChange={(e) =>
                        void updateAppointmentStatus(apt.id, e.target.value as AppointmentStatus)
                      }
                      className="text-xs border border-white/[0.10] rounded-[6px] px-2.5 py-1 bg-[#1B2128] text-[#F1F4F9] focus:outline-none focus:border-[#FF5A36]"
                    >
                      <option value="Confirmed">Confirmed</option>
                      <option value="Rescheduled">Rescheduled</option>
                      <option value="Completed">Completed</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ReportsView() {
  const { clients, contacts, signals, invoices, expenses } = useCrm();

  const totalPipeline = contacts.reduce((acc, c) => acc + c.dealValue, 0);
  const totalRevenue = invoices.reduce((acc, i) => acc + i.amount, 0);
  const totalExpenses = expenses.reduce((acc, e) => acc + e.amount, 0);

  const exportCsv = () => {
    const header = 'First Name,Last Name,Email,Company,Title,Stage,Deal Value\n';
    const rows = contacts
      .map(
        (c) =>
          `"${c.firstName}","${c.lastName}","${c.email}","${c.company}","${c.title}","${c.stage}",${c.dealValue}`,
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'leadforce-pipeline-report.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-white/[0.08] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[2.05rem] font-bold tracking-[-0.03em] leading-[1.1] text-[#F1F4F9]">
            Agency Reports
          </h1>
          <p className="text-[13.5px] text-[#7E8B9B] mt-1.5">
            Pipeline attribution, signal conversion, and retainer margin summary
          </p>
        </div>

        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] cursor-pointer transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download CSV</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#14181D] border border-white/[0.08] rounded-[8px] p-5">
          <p className="font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
            Tracked Pipeline Value
          </p>
          <p className="font-mono-num text-2xl font-semibold text-[#F1F4F9] mt-2">
            {formatCurrency(totalPipeline)}
          </p>
        </div>
        <div className="bg-[#14181D] border border-white/[0.08] rounded-[8px] p-5">
          <p className="font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
            Billed Retainers
          </p>
          <p className="font-mono-num text-2xl font-semibold text-[#F1F4F9] mt-2">
            {formatCurrency(totalRevenue)}
          </p>
        </div>
        <div className="bg-[#14181D] border border-white/[0.08] rounded-[8px] p-5">
          <p className="font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
            Net Margin (Period)
          </p>
          <p className="font-mono-num text-2xl font-semibold text-emerald-400 mt-2">
            {formatCurrency(totalRevenue - totalExpenses)}
          </p>
        </div>
      </div>

      <div className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
        <div className="px-6 py-3.5 border-b border-white/[0.08] bg-[#1B2128]">
          <h2 className="font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
            Client Account Summary
          </h2>
        </div>
        <div className="divide-y divide-white/[0.06] text-sm">
          {clients.map((c) => {
            const cSignals = signals.filter((s) => s.clientId === c.id).length;
            const cContacts = contacts.filter((cnt) => cnt.clientId === c.id).length;
            return (
              <div key={c.id} className="px-6 py-3.5 flex items-center justify-between">
                <div>
                  <p className="font-medium text-[#F1F4F9]">{c.name}</p>
                  <p className="text-xs text-[#7E8B9B]">{c.company}</p>
                </div>
                <p className="font-mono-num text-xs text-[#7E8B9B]">
                  {cSignals} signals · {cContacts} contacts · {c.replyRate.toFixed(1)}% reply
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function BillingView() {
  const { invoices, clients, markInvoicePaid } = useCrm();
  const clientName = (id: string) => clients.find((c) => c.id === id)?.name || 'Client';

  return (
    <div className="space-y-6">
      <div className="border-b border-white/[0.08] pb-5">
        <h1 className="font-display text-2xl sm:text-[2.05rem] font-bold tracking-[-0.03em] leading-[1.1] text-[#F1F4F9]">
          Client Billing
        </h1>
        <p className="text-[13.5px] text-[#7E8B9B] mt-1.5">
          Monthly retainer invoices and settlement log
        </p>
      </div>

      <div className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-white/[0.08] bg-[#1B2128] font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
              <th className="py-3.5 px-6 font-medium">Invoice</th>
              <th className="py-3.5 px-4 font-medium">Client</th>
              <th className="py-3.5 px-4 font-medium">Period</th>
              <th className="py-3.5 px-4 text-right font-medium">Amount</th>
              <th className="py-3.5 px-6 text-right font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06] text-sm">
            {invoices.map((inv) => (
              <tr key={inv.id} className="hover:bg-[#1B2128]/60 transition-colors">
                <td className="py-3.5 px-6 font-mono-num font-medium text-[#F1F4F9]">
                  {inv.invoiceNumber}
                </td>
                <td className="py-3.5 px-4 text-[#7E8B9B]">{clientName(inv.clientId)}</td>
                <td className="py-3.5 px-4 text-xs text-[#7E8B9B]">{inv.period}</td>
                <td className="py-3.5 px-4 text-right font-mono-num font-medium text-[#F1F4F9]">
                  {formatCurrency(inv.amount)}
                </td>
                <td className="py-3.5 px-6 text-right">
                  {inv.status === 'Paid' ? (
                    <span className="font-mono-num text-xs font-medium text-emerald-400">Paid</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void markInvoicePaid(inv.id)}
                      className="px-3 py-1 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer transition-colors"
                    >
                      Mark Paid
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ExpensesView() {
  const { expenses, createExpense, markExpensePaid } = useCrm();
  const [vendor, setVendor] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Infrastructure');
  const [amount, setAmount] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendor.trim()) return;
    await createExpense({
      vendor,
      category,
      amount: Number(amount) || 0,
      period: 'December 2026',
    });
    setVendor('');
    setAmount('');
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-white/[0.08] pb-5">
        <h1 className="font-display text-2xl sm:text-[2.05rem] font-bold tracking-[-0.03em] leading-[1.1] text-[#F1F4F9]">
          Operating Expenses
        </h1>
        <p className="text-[13.5px] text-[#7E8B9B] mt-1.5">
          Outbound sending domains, enrichment credits, and infrastructure costs
        </p>
      </div>

      <form
        onSubmit={(e) => void handleAdd(e)}
        className="bg-[#14181D] border border-white/[0.08] rounded-[8px] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
      >
        <div>
          <label className={LABEL_CLASS}>Vendor</label>
          <input
            required
            value={vendor}
            onChange={(e) => setVendor(e.target.value)}
            placeholder="Cloudflare / Neon / Sendly"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS}>Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
            className={INPUT_CLASS}
          >
            <option value="Infrastructure">Infrastructure</option>
            <option value="Data Enrichment">Data Enrichment</option>
            <option value="Sending Infra">Sending Infra</option>
            <option value="Tooling">Tooling</option>
          </select>
        </div>
        <div>
          <label className={LABEL_CLASS}>Amount ($)</label>
          <input
            required
            type="number"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="250"
            className={`${INPUT_CLASS} font-mono-num`}
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer transition-colors"
        >
          Log Expense
        </button>
      </form>

      <div className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-white/[0.08] bg-[#1B2128] font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
              <th className="py-3.5 px-6 font-medium">Vendor</th>
              <th className="py-3.5 px-4 font-medium">Category</th>
              <th className="py-3.5 px-4 font-medium">Period</th>
              <th className="py-3.5 px-4 text-right font-medium">Amount</th>
              <th className="py-3.5 px-6 text-right font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06] text-sm">
            {expenses.map((exp) => (
              <tr key={exp.id} className="hover:bg-[#1B2128]/60 transition-colors">
                <td className="py-3.5 px-6 font-medium text-[#F1F4F9]">{exp.vendor}</td>
                <td className="py-3.5 px-4 text-xs text-[#7E8B9B]">{exp.category}</td>
                <td className="py-3.5 px-4 text-xs text-[#7E8B9B]">{exp.period}</td>
                <td className="py-3.5 px-4 text-right font-mono-num font-medium text-[#F1F4F9]">
                  {formatCurrency(exp.amount)}
                </td>
                <td className="py-3.5 px-6 text-right">
                  {exp.status === 'Paid' ? (
                    <span className="font-mono-num text-xs font-medium text-emerald-400">Paid</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void markExpensePaid(exp.id)}
                      className="px-2.5 py-1 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] cursor-pointer transition-colors"
                    >
                      Mark Paid
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SettingsView() {
  const {
    workspace,
    integrations,
    refreshIntegrationHealth,
    updateWorkspaceLabels,
  } = useCrm();

  const [neonLabel, setNeonLabel] = useState(
    workspace?.neonEndpointLabel || 'Primary Firestore + Neon Adapter',
  );
  const [workerLabel, setWorkerLabel] = useState(
    workspace?.workerEndpointLabel || 'Express Edge Adapter',
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateWorkspaceLabels(neonLabel, workerLabel);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="border-b border-white/[0.08] pb-5">
        <h1 className="font-display text-2xl sm:text-[2.05rem] font-bold tracking-[-0.03em] leading-[1.1] text-[#F1F4F9]">
          Workspace Settings
        </h1>
        <p className="text-[13.5px] text-[#7E8B9B] mt-1.5">
          Infrastructure adapters and live integration health diagnostics
        </p>
      </div>

      <section className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
        <div className="px-6 py-3.5 border-b border-white/[0.08] bg-[#1B2128] flex items-center justify-between">
          <h2 className="font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
            Integration Diagnostics
          </h2>
          <button
            type="button"
            onClick={() => void refreshIntegrationHealth()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF5A36] hover:text-[#FF7454] cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Re-check Health</span>
          </button>
        </div>

        <div className="divide-y divide-white/[0.06]">
          {integrations.map((item) => (
            <div key={item.id} className="px-6 py-4 flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#F1F4F9]">
                  {item.name} · <span className="text-[#7E8B9B] font-normal">{item.role}</span>
                </p>
                <p className="text-xs text-[#7E8B9B] mt-0.5">{item.detail}</p>
                <p className="font-mono-num text-[11px] text-[#7E8B9B] mt-0.5">{item.envVar}</p>
              </div>
              <span
                className={`font-mono-num text-xs font-medium shrink-0 ${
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
      </section>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-[#14181D] border border-white/[0.08] rounded-[8px] p-6 space-y-4"
      >
        <h2 className="font-display text-base font-bold text-[#F1F4F9]">
          Workers & Neon Adapter Labels
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={LABEL_CLASS}>Database Adapter Label</label>
            <input
              value={neonLabel}
              onChange={(e) => setNeonLabel(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0D0F12] text-[#F1F4F9] border border-white/[0.10] rounded-[6px] focus:outline-none focus:border-[#FF5A36]"
            />
          </div>
          <div>
            <label className={LABEL_CLASS}>Worker Runtime Label</label>
            <input
              value={workerLabel}
              onChange={(e) => setWorkerLabel(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0D0F12] text-[#F1F4F9] border border-white/[0.10] rounded-[6px] focus:outline-none focus:border-[#FF5A36]"
            />
          </div>
        </div>
        <div className="flex items-center justify-end pt-2">
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer transition-colors"
          >
            Save Labels
          </button>
        </div>
      </form>
    </div>
  );
}
