import { useMemo, useState } from 'react';
import { ArrowRight, Columns3, Plus, Search, Table2, Users } from 'lucide-react';
import { useCrm } from '../context/CrmContext';
import { formatCurrency } from '../lib/validation';
import type { ContactRecord, ContactStage } from '../types/crm';

const STAGES: ContactStage[] = ['Signal Detected', 'Qualified', 'Sequenced', 'Replied', 'Booked'];

interface ContactsViewProps {
  scopedClientId?: string | null;
  onOpenNewContact: () => void;
}

export function ContactsView({ scopedClientId = null, onOpenNewContact }: ContactsViewProps) {
  const { contacts, clients, updateContact, openDrawer } = useCrm();
  const [viewMode, setViewMode] = useState<'table' | 'pipeline'>('table');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('ALL');
  const [editingCell, setEditingCell] = useState<{
    id: string;
    field: 'firstName' | 'lastName' | 'company' | 'title' | 'email';
  } | null>(null);
  const [draggedContactId, setDraggedContactId] = useState<string | null>(null);

  const clientName = (id: string) => clients.find((c) => c.id === id)?.name || 'Unassigned';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (scopedClientId && c.clientId !== scopedClientId) return false;
      if (stageFilter !== 'ALL' && c.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        `${c.firstName} ${c.lastName}`.toLowerCase().includes(q) ||
        c.company.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q)
      );
    });
  }, [contacts, scopedClientId, stageFilter, search]);

  const commitInlineEdit = (
    contact: ContactRecord,
    field: 'firstName' | 'lastName' | 'company' | 'title' | 'email',
    nextValue: string,
  ) => {
    setEditingCell(null);
    const trimmed = nextValue.trim();
    if (!trimmed || trimmed === contact[field]) return;
    void updateContact(contact.id, { [field]: trimmed });
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-white/[0.08] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[2.05rem] font-bold tracking-[-0.03em] leading-[1.1] text-[#F1F4F9]">
            {scopedClientId ? 'Account Pipeline & Contacts' : 'Contacts & Outbound Pipeline'}
          </h1>
          <p className="text-[13.5px] text-[#7E8B9B] mt-1.5">
            Click any cell to edit inline or switch to Kanban pipeline view
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-[#14181D] border border-white/[0.08] rounded-[6px]">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-[4px] cursor-pointer transition-colors ${
                viewMode === 'table'
                  ? 'bg-[#1B2128] text-[#F1F4F9] border border-white/[0.08]'
                  : 'text-[#7E8B9B] hover:text-[#F1F4F9] border border-transparent'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Table</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('pipeline')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-[4px] cursor-pointer transition-colors ${
                viewMode === 'pipeline'
                  ? 'bg-[#1B2128] text-[#F1F4F9] border border-white/[0.08]'
                  : 'text-[#7E8B9B] hover:text-[#F1F4F9] border border-transparent'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>Pipeline</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenNewContact}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer whitespace-nowrap transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Contact</span>
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#14181D] border border-white/[0.08] rounded-[8px] px-4 py-2.5">
        <div className="flex items-center gap-2.5 flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#7E8B9B] shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name, company, title, or email..."
            className="w-full bg-transparent text-sm text-[#F1F4F9] placeholder:text-[#7E8B9B] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className="text-xs border border-white/[0.10] rounded-[6px] px-2.5 py-1.5 bg-[#1B2128] text-[#F1F4F9] focus:outline-none focus:border-[#FF5A36]"
          >
            <option value="ALL">All Stages ({contacts.length})</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {viewMode === 'table' ? (
        <div className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#1B2128] font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
                  <th className="py-3.5 pl-5 pr-3 font-medium">Contact</th>
                  <th className="py-3.5 px-3 font-medium">Company</th>
                  <th className="py-3.5 px-3 font-medium">Title</th>
                  <th className="py-3.5 px-3 font-medium">Email</th>
                  {!scopedClientId && <th className="py-3.5 px-3 font-medium">Client</th>}
                  <th className="py-3.5 px-3 font-medium">Stage</th>
                  <th className="py-3.5 px-3 text-right font-medium whitespace-nowrap">Deal Value</th>
                  <th className="py-3.5 pl-3 pr-5 text-right font-medium whitespace-nowrap">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-[13px]">
                {filtered.map((contact) => (
                  <tr key={contact.id} className="h-[44px] hover:bg-[#1B2128]/60 transition-colors">
                    <td className="pl-5 pr-3 py-2 font-medium text-[#F1F4F9]">
                      {editingCell?.id === contact.id && editingCell.field === 'firstName' ? (
                        <input
                          autoFocus
                          defaultValue={contact.firstName}
                          onBlur={(e) => commitInlineEdit(contact, 'firstName', e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              commitInlineEdit(contact, 'firstName', e.currentTarget.value);
                            }
                          }}
                          className="w-28 px-2 py-0.5 bg-[#0D0F12] text-[#F1F4F9] border border-[#FF5A36] rounded text-[13px] focus:outline-none"
                        />
                      ) : (
                        <span
                          onClick={() => setEditingCell({ id: contact.id, field: 'firstName' })}
                          className="block max-w-[140px] truncate cursor-text hover:underline"
                          title={`${contact.firstName} ${contact.lastName} — click to edit first name`}
                        >
                          {contact.firstName} {contact.lastName}
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-2 text-[#F1F4F9]">
                      {editingCell?.id === contact.id && editingCell.field === 'company' ? (
                        <input
                          autoFocus
                          defaultValue={contact.company}
                          onBlur={(e) => commitInlineEdit(contact, 'company', e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              commitInlineEdit(contact, 'company', e.currentTarget.value);
                            }
                          }}
                          className="w-32 px-2 py-0.5 bg-[#0D0F12] text-[#F1F4F9] border border-[#FF5A36] rounded text-[13px] focus:outline-none"
                        />
                      ) : (
                        <span
                          onClick={() => setEditingCell({ id: contact.id, field: 'company' })}
                          className="block max-w-[120px] truncate cursor-text hover:underline"
                          title={contact.company}
                        >
                          {contact.company}
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-2 text-[#7E8B9B]">
                      {editingCell?.id === contact.id && editingCell.field === 'title' ? (
                        <input
                          autoFocus
                          defaultValue={contact.title}
                          onBlur={(e) => commitInlineEdit(contact, 'title', e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              commitInlineEdit(contact, 'title', e.currentTarget.value);
                            }
                          }}
                          className="w-36 px-2 py-0.5 bg-[#0D0F12] text-[#F1F4F9] border border-[#FF5A36] rounded text-[13px] focus:outline-none"
                        />
                      ) : (
                        <span
                          onClick={() => setEditingCell({ id: contact.id, field: 'title' })}
                          className="block max-w-[160px] truncate cursor-text hover:underline"
                          title={contact.title}
                        >
                          {contact.title}
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-2 text-[#7E8B9B] font-mono-num text-xs">
                      {editingCell?.id === contact.id && editingCell.field === 'email' ? (
                        <input
                          autoFocus
                          defaultValue={contact.email}
                          onBlur={(e) => commitInlineEdit(contact, 'email', e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              commitInlineEdit(contact, 'email', e.currentTarget.value);
                            }
                          }}
                          className="w-40 px-2 py-0.5 bg-[#0D0F12] text-[#F1F4F9] border border-[#FF5A36] rounded text-xs focus:outline-none"
                        />
                      ) : (
                        <span
                          onClick={() => setEditingCell({ id: contact.id, field: 'email' })}
                          className="block max-w-[170px] truncate cursor-text hover:underline"
                          title={contact.email}
                        >
                          {contact.email}
                        </span>
                      )}
                    </td>

                    {!scopedClientId && (
                      <td className="px-3 py-2 text-xs text-[#7E8B9B]">
                        <span className="block max-w-[110px] truncate" title={clientName(contact.clientId)}>
                          {clientName(contact.clientId)}
                        </span>
                      </td>
                    )}

                    <td className="px-3 py-2 whitespace-nowrap">
                      <select
                        value={contact.stage}
                        onChange={(e) =>
                          void updateContact(contact.id, {
                            stage: e.target.value as ContactStage,
                          })
                        }
                        className="text-xs border border-white/[0.10] rounded-[6px] px-2 py-1 bg-[#1B2128] text-[#F1F4F9] focus:outline-none focus:border-[#FF5A36] max-w-[132px]"
                      >
                        {STAGES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="px-3 py-2 text-right font-mono-num text-[#F1F4F9] whitespace-nowrap">
                      {formatCurrency(contact.dealValue)}
                    </td>

                    <td className="pl-3 pr-5 py-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openDrawer({ kind: 'contact', id: contact.id })}
                        className="text-xs font-semibold text-[#FF5A36] hover:text-[#FF7454] cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filtered.length === 0 && (
            <div className="py-16 px-6 flex flex-col items-center justify-center gap-3">
              <div className="w-[42px] h-[42px] border border-dashed border-white/[0.16] rounded-full flex items-center justify-center text-[#7E8B9B]">
                <Users className="w-5 h-5" />
              </div>
              <p className="font-mono-num text-xs uppercase tracking-[0.06em] text-[#7E8B9B]">
                No contacts match your current filter
              </p>
            </div>
          )}

          <div className="px-6 py-3 border-t border-white/[0.08] bg-[#1B2128] font-mono-num text-[10.5px] uppercase tracking-[0.06em] text-[#7E8B9B] flex justify-between">
            <span>
              Showing {filtered.length} of {contacts.length} contacts
            </span>
            <span>Pipeline Engine · Inline Edit Active</span>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-3 overflow-x-auto pb-2">
          {STAGES.map((stage) => {
            const stageContacts = filtered.filter((c) => c.stage === stage);
            const stageTotal = stageContacts.reduce((acc, c) => acc + c.dealValue, 0);
            const nextStageIdx = STAGES.indexOf(stage) + 1;
            const nextStage = nextStageIdx < STAGES.length ? STAGES[nextStageIdx] : null;

            return (
              <div
                key={stage}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedContactId) {
                    void updateContact(draggedContactId, { stage });
                    setDraggedContactId(null);
                  }
                }}
                className="bg-[#14181D] border border-white/[0.08] rounded-[8px] p-3 min-h-[360px] flex flex-col"
              >
                <div className="flex items-center justify-between mb-3 px-1 pb-2 border-b border-white/[0.06]">
                  <div>
                    <p className="text-xs font-semibold text-[#F1F4F9]">{stage}</p>
                    <p className="font-mono-num text-[11px] text-[#7E8B9B] mt-0.5">
                      {stageContacts.length} · {formatCurrency(stageTotal)}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 flex-1">
                  {stageContacts.map((contact) => (
                    <div
                      key={contact.id}
                      draggable
                      onDragStart={() => setDraggedContactId(contact.id)}
                      onDragEnd={() => setDraggedContactId(null)}
                      className="bg-[#1B2128] border border-white/[0.08] rounded-[6px] p-3 hover:border-white/[0.16] transition-colors cursor-grab"
                    >
                      <button
                        type="button"
                        onClick={() => openDrawer({ kind: 'contact', id: contact.id })}
                        className="text-left w-full cursor-pointer"
                      >
                        <p className="text-sm font-medium text-[#F1F4F9]">
                          {contact.firstName} {contact.lastName}
                        </p>
                        <p className="text-xs text-[#7E8B9B] mt-0.5 truncate">
                          {contact.company} · {contact.title}
                        </p>
                      </button>

                      <div className="mt-2.5 pt-2 border-t border-white/[0.06] flex items-center justify-between">
                        <span className="font-mono-num text-xs font-medium text-[#F1F4F9]">
                          {formatCurrency(contact.dealValue)}
                        </span>
                        {nextStage && (
                          <button
                            type="button"
                            onClick={() => void updateContact(contact.id, { stage: nextStage })}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF5A36] hover:text-[#FF7454] cursor-pointer"
                            title={`Move to ${nextStage}`}
                          >
                            <span>Advance</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
