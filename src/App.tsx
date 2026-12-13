/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { CommandPalette } from './components/CommandPalette';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NewRecordModal } from './components/NewRecordModal';
import { RecordDrawer } from './components/RecordDrawer';
import { WorkspaceShell } from './components/WorkspaceShell';
import { CrmProvider, useCrm } from './context/CrmContext';
import { ClientWorkspaceView } from './views/ClientWorkspaceView';
import { ContactsView } from './views/ContactsView';
import { DashboardView } from './views/DashboardView';
import { SequencesView } from './views/SequencesView';
import { SignalsView } from './views/SignalsView';
import {
  AppointmentsView,
  BillingView,
  DistrictsView,
  ExpensesView,
  InboxView,
  LandingPagesView,
  ReportsView,
  SettingsView,
} from './views/SubPages';
import { TasksApprovalsView } from './views/TasksApprovalsView';

function CrmWorkspaceRouter() {
  const { authReady, user, activeRoute, selectedClientId } = useCrm();
  const [newModalKind, setNewModalKind] = useState<'contact' | 'signal' | 'task' | 'client' | null>(
    null,
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0D0F12] flex items-center justify-center">
        <p className="font-mono-num text-xs uppercase tracking-[0.1em] text-[#7E8B9B]">
          Loading LeadForce CRM...
        </p>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  const renderView = () => {
    switch (activeRoute) {
      case 'dashboard':
        return <DashboardView onOpenNewModal={(k) => setNewModalKind(k)} />;
      case 'daily-tasks':
        return <TasksApprovalsView mode="daily-tasks" onOpenNewTask={() => setNewModalKind('task')} />;
      case 'approvals':
        return <TasksApprovalsView mode="approvals" onOpenNewTask={() => setNewModalKind('task')} />;
      case 'client-detail':
        return (
          <ClientWorkspaceView
            clientId={selectedClientId || ''}
            onOpenNewContact={() => setNewModalKind('contact')}
          />
        );
      case 'signals':
        return <SignalsView onOpenNewSignal={() => setNewModalKind('signal')} />;
      case 'districts':
        return <DistrictsView />;
      case 'contacts':
        return <ContactsView onOpenNewContact={() => setNewModalKind('contact')} />;
      case 'sequences':
        return <SequencesView />;
      case 'inbox':
        return <InboxView />;
      case 'landing-pages':
        return <LandingPagesView />;
      case 'appointments':
        return <AppointmentsView />;
      case 'reports':
        return <ReportsView />;
      case 'billing':
        return <BillingView />;
      case 'expenses':
        return <ExpensesView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView onOpenNewModal={(k) => setNewModalKind(k)} />;
    }
  };

  return (
    <WorkspaceShell onOpenNewModal={(k) => setNewModalKind(k)}>
      {renderView()}
      <CommandPalette />
      <RecordDrawer />
      <NewRecordModal kind={newModalKind} onClose={() => setNewModalKind(null)} />
    </WorkspaceShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CrmProvider>
        <CrmWorkspaceRouter />
      </CrmProvider>
    </ErrorBoundary>
  );
}
