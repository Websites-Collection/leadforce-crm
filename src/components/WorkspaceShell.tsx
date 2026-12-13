import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  CalendarCheck,
  CheckSquare,
  Command as CommandIcon,
  CreditCard,
  Globe,
  Inbox,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MapPin,
  Menu,
  Plus,
  Receipt,
  Settings,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { useCrm } from '../context/CrmContext';
import type { NavRoute } from '../types/crm';

interface WorkspaceShellProps {
  children: React.ReactNode;
  onOpenNewModal: (kind: 'contact' | 'signal' | 'task' | 'client') => void;
}

const ROUTE_TITLES: Record<NavRoute, { section: string; label: string }> = {
  dashboard: { section: 'Command', label: 'Dashboard' },
  'daily-tasks': { section: 'Command', label: 'Daily Tasks' },
  approvals: { section: 'Command', label: 'Approvals' },
  'client-detail': { section: 'Clients', label: 'Account Workspace' },
  signals: { section: 'Intelligence', label: 'Signals' },
  districts: { section: 'Intelligence', label: 'Districts' },
  contacts: { section: 'Intelligence', label: 'Contacts' },
  sequences: { section: 'Campaigns', label: 'Sequences' },
  inbox: { section: 'Campaigns', label: 'Inbox' },
  'landing-pages': { section: 'Campaigns', label: 'Landing Pages' },
  appointments: { section: 'Campaigns', label: 'Appointments' },
  reports: { section: 'Business', label: 'Reports' },
  billing: { section: 'Business', label: 'Billing' },
  expenses: { section: 'Business', label: 'Expenses' },
  settings: { section: 'Business', label: 'Settings' },
};

export function WorkspaceShell({ children, onOpenNewModal }: WorkspaceShellProps) {
  const {
    user,
    workspace,
    clients,
    tasks,
    inquiries,
    activeRoute,
    selectedClientId,
    navigate,
    toggleWorkforce,
    setCommandOpen,
    logout,
    bannerMessage,
    clearBanner,
  } = useCrm();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const pendingApprovalsCount = tasks.filter(
    (t) => t.requiresApproval && t.status !== 'Approved' && t.status !== 'Completed',
  ).length;
  const unreadInboxCount = inquiries.filter((i) => i.status === 'Needs Reply').length;

  const selectedClient = clients.find((c) => c.id === selectedClientId);
  const routeMeta = ROUTE_TITLES[activeRoute];
  const breadcrumbLabel =
    activeRoute === 'client-detail' && selectedClient ? selectedClient.name : routeMeta.label;

  const handleNav = (route: NavRoute, clientId: string | null = null) => {
    navigate(route, clientId);
    setMobileMenuOpen(false);
  };

  const navItemClass = (isActive: boolean) =>
    `group w-full flex items-center justify-between px-3 py-2 rounded-[6px] text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
      isActive
        ? 'text-[#F1F4F9] bg-[rgba(255,90,54,0.12)] border-[rgba(255,90,54,0.25)]'
        : 'text-[#7E8B9B] border-transparent hover:text-[#F1F4F9] hover:bg-[#1B2128]'
    }`;

  const iconClass = (isActive: boolean) =>
    `w-4 h-4 shrink-0 transition-colors ${
      isActive ? 'text-[#FF5A36]' : 'text-[#454E59] group-hover:text-[#7E8B9B]'
    }`;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#14181D] border-r border-white/[0.08] w-[260px] shrink-0">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/[0.08] shrink-0">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="font-display font-extrabold text-[15px] tracking-[-0.03em] text-[#F1F4F9] flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span
            className="inline-block w-2 h-2 rounded-[2px] bg-[#FF5A36] shrink-0"
            aria-hidden="true"
          />
          <span>LeadForce CRM</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-[#7E8B9B] hover:text-[#F1F4F9] rounded-md cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-4 py-5 space-y-6">
        <div>
          <p className="px-2.5 mb-2 font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
            Command
          </p>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => handleNav('dashboard')}
              className={navItemClass(activeRoute === 'dashboard')}
            >
              <span className="flex items-center gap-2.5 truncate">
                <LayoutDashboard className={iconClass(activeRoute === 'dashboard')} />
                <span>Dashboard</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleNav('daily-tasks')}
              className={navItemClass(activeRoute === 'daily-tasks')}
            >
              <span className="flex items-center gap-2.5 truncate">
                <ListChecks className={iconClass(activeRoute === 'daily-tasks')} />
                <span>Daily Tasks</span>
              </span>
              {tasks.filter((t) => t.status !== 'Completed').length > 0 && (
                <span className="font-mono-num text-[11px] text-[#7E8B9B]">
                  {tasks.filter((t) => t.status !== 'Completed').length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleNav('approvals')}
              className={navItemClass(activeRoute === 'approvals')}
            >
              <span className="flex items-center gap-2.5 truncate">
                <CheckSquare className={iconClass(activeRoute === 'approvals')} />
                <span>Approvals</span>
              </span>
              {pendingApprovalsCount > 0 && (
                <span className="font-mono-num text-[11px] font-medium text-[#FF7454]">
                  {pendingApprovalsCount}
                </span>
              )}
            </button>
          </div>
        </div>

        <div>
          <div className="px-2.5 mb-2 flex items-center justify-between">
            <p className="font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
              Clients
            </p>
            <button
              type="button"
              onClick={() => onOpenNewModal('client')}
              className="text-[#7E8B9B] hover:text-[#F1F4F9] p-0.5 rounded cursor-pointer transition-colors"
              title="Add client"
              aria-label="Add client"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-0.5">
            {clients.length === 0 ? (
              <p className="px-3 py-2 text-xs text-[#7E8B9B] italic">No clients yet</p>
            ) : (
              clients.map((client) => {
                const active = activeRoute === 'client-detail' && selectedClientId === client.id;
                return (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => handleNav('client-detail', client.id)}
                    className={navItemClass(active)}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      {client.avatarUrl ? (
                        <img
                          src={client.avatarUrl}
                          alt={client.name}
                          referrerPolicy="no-referrer"
                          className="w-4 h-4 rounded-full object-cover shrink-0 border border-white/[0.12]"
                        />
                      ) : (
                        <span className="w-4 h-4 rounded-full bg-[#1B2128] border border-white/[0.12] text-[10px] font-semibold text-[#F1F4F9] flex items-center justify-center shrink-0">
                          {client.name.charAt(0)}
                        </span>
                      )}
                      <span className="truncate">{client.name}</span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div>
          <p className="px-2.5 mb-2 font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
            Intelligence
          </p>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => handleNav('signals')}
              className={navItemClass(activeRoute === 'signals')}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Activity className={iconClass(activeRoute === 'signals')} />
                <span>Signals</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleNav('districts')}
              className={navItemClass(activeRoute === 'districts')}
            >
              <span className="flex items-center gap-2.5 truncate">
                <MapPin className={iconClass(activeRoute === 'districts')} />
                <span>Districts</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleNav('contacts')}
              className={navItemClass(activeRoute === 'contacts')}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Users className={iconClass(activeRoute === 'contacts')} />
                <span>Contacts</span>
              </span>
            </button>
          </div>
        </div>

        <div>
          <p className="px-2.5 mb-2 font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
            Campaigns
          </p>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => handleNav('sequences')}
              className={navItemClass(activeRoute === 'sequences')}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Workflow className={iconClass(activeRoute === 'sequences')} />
                <span>Sequences</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleNav('inbox')}
              className={navItemClass(activeRoute === 'inbox')}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Inbox className={iconClass(activeRoute === 'inbox')} />
                <span>Inbox</span>
              </span>
              {unreadInboxCount > 0 && (
                <span className="font-mono-num text-[11px] font-medium text-[#FF5A36]">
                  {unreadInboxCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleNav('landing-pages')}
              className={navItemClass(activeRoute === 'landing-pages')}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Globe className={iconClass(activeRoute === 'landing-pages')} />
                <span>Landing Pages</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleNav('appointments')}
              className={navItemClass(activeRoute === 'appointments')}
            >
              <span className="flex items-center gap-2.5 truncate">
                <CalendarCheck className={iconClass(activeRoute === 'appointments')} />
                <span>Appointments</span>
              </span>
            </button>
          </div>
        </div>

        <div>
          <p className="px-2.5 mb-2 font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
            Business
          </p>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => handleNav('reports')}
              className={navItemClass(activeRoute === 'reports')}
            >
              <span className="flex items-center gap-2.5 truncate">
                <BarChart3 className={iconClass(activeRoute === 'reports')} />
                <span>Reports</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleNav('billing')}
              className={navItemClass(activeRoute === 'billing')}
            >
              <span className="flex items-center gap-2.5 truncate">
                <CreditCard className={iconClass(activeRoute === 'billing')} />
                <span>Billing</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleNav('expenses')}
              className={navItemClass(activeRoute === 'expenses')}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Receipt className={iconClass(activeRoute === 'expenses')} />
                <span>Expenses</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleNav('settings')}
              className={navItemClass(activeRoute === 'settings')}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Settings className={iconClass(activeRoute === 'settings')} />
                <span>Settings</span>
              </span>
            </button>
          </div>
        </div>
      </nav>

      <div className="px-5 py-4 border-t border-white/[0.08] flex items-center justify-between gap-2 bg-black/15 shrink-0">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-[#F1F4F9] truncate">
            {user?.displayName || workspace?.operatorName || 'Operator'}
          </p>
          <p className="font-mono-num text-[10.5px] text-[#7E8B9B] truncate">{user?.email}</p>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="p-1.5 text-[#7E8B9B] hover:text-[#F1F4F9] rounded-md transition-colors cursor-pointer shrink-0"
          title="Sign out"
          aria-label="Sign out"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0D0F12] flex text-[#F1F4F9]">
      <aside className="hidden lg:block sticky top-0 h-screen">{sidebarContent}</aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-[#14181D] border-b border-white/[0.08] px-4 lg:px-8 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-[#7E8B9B] hover:text-[#F1F4F9] rounded-md cursor-pointer shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs min-w-0 truncate">
              <span className="hidden sm:inline font-mono-num uppercase tracking-[0.08em] text-[#7E8B9B] whitespace-nowrap shrink-0">
                {routeMeta.section}
              </span>
              <span className="hidden sm:inline text-[#7E8B9B] shrink-0">/</span>
              <span className="text-[13px] font-semibold text-[#F1F4F9] truncate">
                {breadcrumbLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#7E8B9B] hover:text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CommandIcon className="w-3.5 h-3.5 text-[#7E8B9B]" />
              <span>Quick Jump</span>
              <kbd className="font-mono-num text-[10px] text-[#7E8B9B] bg-[#0D0F12] border border-white/[0.08] px-1.5 py-0.5 rounded-[4px]">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => void toggleWorkforce()}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-medium border rounded-[6px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                workspace?.workforceActive
                  ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15'
                  : 'border-white/[0.08] bg-[#1B2128] text-[#7E8B9B] hover:text-[#F1F4F9]'
              }`}
              title="Toggle Workforce execution mode"
            >
              <span>Workforce: {workspace?.workforceActive ? 'Active' : 'Paused'}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenNewModal('contact')}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Record</span>
            </button>
          </div>
        </header>

        {bannerMessage && (
          <div
            className={`px-6 lg:px-8 py-2.5 border-b text-xs flex items-center justify-between gap-4 ${
              bannerMessage.tone === 'error'
                ? 'bg-red-500/10 border-red-500/25 text-red-300'
                : bannerMessage.tone === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                : 'bg-[#1B2128] border-white/[0.08] text-[#F1F4F9]'
            }`}
          >
            <span>{bannerMessage.text}</span>
            <button
              type="button"
              onClick={clearBanner}
              className="text-current opacity-80 hover:opacity-100 font-medium cursor-pointer whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1 px-6 py-8 lg:px-10 lg:py-9 max-w-[1360px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
