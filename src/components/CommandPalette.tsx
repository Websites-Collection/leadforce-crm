import { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useCrm } from '../context/CrmContext';
import type { NavRoute } from '../types/crm';

const STATIC_ROUTES: Array<{ route: NavRoute; label: string; group: string }> = [
  { route: 'dashboard', label: 'Dashboard', group: 'Command' },
  { route: 'daily-tasks', label: 'Daily Tasks', group: 'Command' },
  { route: 'approvals', label: 'Approvals', group: 'Command' },
  { route: 'signals', label: 'Signals', group: 'Intelligence' },
  { route: 'districts', label: 'Districts', group: 'Intelligence' },
  { route: 'contacts', label: 'Contacts', group: 'Intelligence' },
  { route: 'sequences', label: 'Sequences', group: 'Campaigns' },
  { route: 'inbox', label: 'Inbox', group: 'Campaigns' },
  { route: 'landing-pages', label: 'Landing Pages', group: 'Campaigns' },
  { route: 'appointments', label: 'Appointments', group: 'Campaigns' },
  { route: 'reports', label: 'Reports', group: 'Business' },
  { route: 'billing', label: 'Billing', group: 'Business' },
  { route: 'expenses', label: 'Expenses', group: 'Business' },
  { route: 'settings', label: 'Settings', group: 'Business' },
];

export function CommandPalette() {
  const {
    commandOpen,
    setCommandOpen,
    clients,
    contacts,
    signals,
    navigate,
    openDrawer,
  } = useCrm();
  const [queryText, setQueryText] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen(!commandOpen);
      } else if (e.key === 'Escape' && commandOpen) {
        setCommandOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandOpen, setCommandOpen]);

  useEffect(() => {
    if (!commandOpen) setQueryText('');
  }, [commandOpen]);

  const q = queryText.trim().toLowerCase();

  const filteredRoutes = useMemo(
    () =>
      STATIC_ROUTES.filter(
        (r) => !q || r.label.toLowerCase().includes(q) || r.group.toLowerCase().includes(q),
      ).slice(0, 6),
    [q],
  );

  const filteredClients = useMemo(
    () =>
      clients.filter(
        (c) => !q || c.name.toLowerCase().includes(q) || c.company.toLowerCase().includes(q),
      ),
    [clients, q],
  );

  const filteredContacts = useMemo(
    () =>
      contacts
        .filter(
          (c) =>
            !q ||
            `${c.firstName} ${c.lastName}`.toLowerCase().includes(q) ||
            c.company.toLowerCase().includes(q) ||
            c.email.toLowerCase().includes(q),
        )
        .slice(0, 5),
    [contacts, q],
  );

  const filteredSignals = useMemo(
    () =>
      signals
        .filter(
          (s) => !q || s.title.toLowerCase().includes(q) || s.company.toLowerCase().includes(q),
        )
        .slice(0, 4),
    [signals, q],
  );

  if (!commandOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
        onClick={() => setCommandOpen(false)}
      />
      <div className="relative z-10 w-full max-w-xl bg-[#14181D] border border-white/[0.12] rounded-[8px] overflow-hidden shadow-2xl">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.08] bg-[#1B2128]">
          <Search className="w-4 h-4 text-[#7E8B9B] shrink-0" />
          <input
            type="text"
            autoFocus
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Jump to view, client, contact, or buying signal..."
            className="w-full bg-transparent text-sm text-[#F1F4F9] placeholder:text-[#7E8B9B] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setCommandOpen(false)}
            className="p-1 text-[#7E8B9B] hover:text-[#F1F4F9] rounded cursor-pointer"
            aria-label="Close command menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto divide-y divide-white/[0.06]">
          {filteredClients.length > 0 && (
            <div className="p-2">
              <p className="px-2.5 py-1.5 font-mono-num text-[10px] uppercase tracking-[0.12em] text-[#7E8B9B]">
                Clients
              </p>
              {filteredClients.map((client) => (
                <button
                  key={client.id}
                  type="button"
                  onClick={() => {
                    navigate('client-detail', client.id);
                    setCommandOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 text-left text-sm text-[#F1F4F9] hover:bg-[#1B2128] rounded-[6px] cursor-pointer transition-colors"
                >
                  <span className="font-medium">{client.name}</span>
                  <span className="text-xs text-[#7E8B9B]">{client.company}</span>
                </button>
              ))}
            </div>
          )}

          {filteredContacts.length > 0 && (
            <div className="p-2">
              <p className="px-2.5 py-1.5 font-mono-num text-[10px] uppercase tracking-[0.12em] text-[#7E8B9B]">
                Contacts
              </p>
              {filteredContacts.map((contact) => (
                <button
                  key={contact.id}
                  type="button"
                  onClick={() => {
                    navigate('contacts');
                    openDrawer({ kind: 'contact', id: contact.id });
                    setCommandOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 text-left text-sm text-[#F1F4F9] hover:bg-[#1B2128] rounded-[6px] cursor-pointer transition-colors"
                >
                  <span>
                    {contact.firstName} {contact.lastName}
                  </span>
                  <span className="text-xs text-[#7E8B9B]">
                    {contact.company} · {contact.stage}
                  </span>
                </button>
              ))}
            </div>
          )}

          {filteredSignals.length > 0 && (
            <div className="p-2">
              <p className="px-2.5 py-1.5 font-mono-num text-[10px] uppercase tracking-[0.12em] text-[#7E8B9B]">
                Signals
              </p>
              {filteredSignals.map((sig) => (
                <button
                  key={sig.id}
                  type="button"
                  onClick={() => {
                    navigate('signals');
                    openDrawer({ kind: 'signal', id: sig.id });
                    setCommandOpen(false);
                  }}
                  className="w-full flex items-center justify-between gap-4 px-2.5 py-2 text-left text-sm text-[#F1F4F9] hover:bg-[#1B2128] rounded-[6px] cursor-pointer transition-colors"
                >
                  <span className="truncate">{sig.title}</span>
                  <span className="text-xs text-[#7E8B9B] shrink-0">{sig.company}</span>
                </button>
              ))}
            </div>
          )}

          {filteredRoutes.length > 0 && (
            <div className="p-2">
              <p className="px-2.5 py-1.5 font-mono-num text-[10px] uppercase tracking-[0.12em] text-[#7E8B9B]">
                Workspace Views
              </p>
              {filteredRoutes.map((item) => (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => {
                    navigate(item.route);
                    setCommandOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 text-left text-sm text-[#F1F4F9] hover:bg-[#1B2128] rounded-[6px] cursor-pointer transition-colors"
                >
                  <span>{item.label}</span>
                  <span className="font-mono-num text-[11px] text-[#7E8B9B]">{item.group}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
