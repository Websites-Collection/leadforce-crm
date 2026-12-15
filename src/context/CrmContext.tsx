import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, OperationType } from '../lib/firebase';
import { generateDocId } from '../lib/ids';
import { clampNonNegativeNumber, clampPercentage, clampText, sanitizeSlug } from '../lib/validation';
import type {
  AppointmentRecord,
  AppointmentStatus,
  ClientRecord,
  ClientStatus,
  ContactRecord,
  ContactStage,
  DrawerSelection,
  ExpenseCategory,
  ExpenseRecord,
  ExpenseStatus,
  InquiryRecord,
  InquiryStatus,
  IntegrationHealthItem,
  InvoiceRecord,
  LandingPageRecord,
  LandingPageStatus,
  NavRoute,
  SequenceRecord,
  SequenceStatus,
  SequenceStep,
  SequenceTrigger,
  SignalCategory,
  SignalRecord,
  SignalStatus,
  TaskCategory,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  WorkspaceConfig,
} from '../types/crm';

interface CrmContextValue {
  authReady: boolean;
  isLocalMode: boolean;
  user: User | null;
  loadingData: boolean;
  actionBusy: boolean;
  bannerMessage: { tone: 'info' | 'error' | 'success'; text: string } | null;
  clearBanner: () => void;
  workspace: WorkspaceConfig | null;
  clients: ClientRecord[];
  signals: SignalRecord[];
  contacts: ContactRecord[];
  tasks: TaskRecord[];
  sequences: SequenceRecord[];
  inquiries: InquiryRecord[];
  landingPages: LandingPageRecord[];
  appointments: AppointmentRecord[];
  invoices: InvoiceRecord[];
  expenses: ExpenseRecord[];
  integrations: IntegrationHealthItem[];
  integrationsCheckedAt: string | null;
  neonSummary: {
    configured: boolean;
    totalLeads: number;
    verifiedLeads: number;
    districts: Array<{ district: string; state: string; totalLeads: number; verifiedLeads: number }>;
    runs: Array<{
      scraper_run_id: string;
      client_id: string;
      delivered_count: number;
      manual_review_count: number;
      rejected_count: number;
      received_at: string;
    }>;
  };
  syncNeonLeads: () => Promise<void>;
  activeRoute: NavRoute;
  selectedClientId: string | null;
  drawer: DrawerSelection;
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  navigate: (route: NavRoute, clientId?: string | null) => void;
  openDrawer: (selection: DrawerSelection) => void;
  enterLocalWorkspace: () => void;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  toggleWorkforce: () => Promise<void>;
  updateWorkspaceLabels: (neonLabel: string, workerLabel: string) => Promise<void>;
  refreshIntegrationHealth: () => Promise<void>;
  updateContact: (contactId: string, patch: Partial<ContactRecord>) => Promise<void>;
  createContact: (input: {
    clientId: string;
    firstName: string;
    lastName: string;
    email: string;
    company: string;
    title: string;
    district: string;
    stage: ContactStage;
    dealValue: number;
  }) => Promise<void>;
  deleteContact: (contactId: string) => Promise<void>;
  updateSignalStatus: (signalId: string, status: SignalStatus) => Promise<void>;
  convertSignalToContact: (signal: SignalRecord) => Promise<void>;
  createSignal: (input: {
    clientId: string;
    title: string;
    company: string;
    district: string;
    category: SignalCategory;
    confidence: number;
    summary: string;
  }) => Promise<void>;
  updateTaskStatus: (taskId: string, status: TaskStatus) => Promise<void>;
  createTask: (input: {
    clientId: string;
    title: string;
    description: string;
    category: TaskCategory;
    priority: TaskPriority;
    dueLabel: string;
    requiresApproval: boolean;
  }) => Promise<void>;
  createClient: (input: {
    name: string;
    company: string;
    role: string;
    email: string;
    retainerMonthly: number;
    targetBookings: number;
    district: string;
  }) => Promise<void>;
  updateClientStatus: (clientId: string, status: ClientStatus) => Promise<void>;
  updateSequenceStatus: (sequenceId: string, status: SequenceStatus) => Promise<void>;
  updateSequenceSteps: (sequenceId: string, steps: SequenceStep[]) => Promise<void>;
  createSequence: (input: {
    clientId: string;
    name: string;
    triggerType: SequenceTrigger;
  }) => Promise<void>;
  updateInquiry: (inquiryId: string, patch: { status?: InquiryStatus; replyDraft?: string }) => Promise<void>;
  toggleLandingPageStatus: (pageId: string, status: LandingPageStatus) => Promise<void>;
  createLandingPage: (input: { clientId: string; title: string; slug: string }) => Promise<void>;
  updateAppointmentStatus: (appointmentId: string, status: AppointmentStatus) => Promise<void>;
  markInvoicePaid: (invoiceId: string) => Promise<void>;
  createExpense: (input: { vendor: string; category: ExpenseCategory; amount: number; period: string }) => Promise<void>;
  markExpensePaid: (expenseId: string) => Promise<void>;
  runLocalAgent: (
    mode: 'briefing' | 'analyze-signal' | 'analyze-contact' | 'draft-reply',
    context: Record<string, unknown>,
    options?: { previousInteractionId?: string; followUp?: string },
  ) => Promise<{
    summary: string;
    recommendations: string[];
    generatedAt: string;
    provider?: string;
    model?: string;
    api?: string;
    interactionId?: string;
    fallback?: boolean;
  }>;
  scoreLocalRecord: (
    kind: 'signal' | 'contact',
    context: Record<string, unknown>,
  ) => Promise<{
    kind: 'signal' | 'contact';
    provider?: string;
    api: string;
    model: string;
    pursueProbability: number;
    pursueConfidence: number;
    priority: 'immediate' | 'nurture' | 'monitor' | 'disqualify';
    priorityConfidence: number;
    readinessScore: number;
    readinessMax: number;
    readinessLabel: string;
    generatedAt: string;
    fallback?: boolean;
  }>;
}

const CrmContext = createContext<CrmContextValue | null>(null);

const LOCAL_MODE_STORAGE_KEY = 'leadforce_local_mode_v1';
const LOCAL_DATA_STORAGE_KEY = 'leadforce_local_workspace_v1';
const LEGACY_DEMO_STORAGE_KEY = 'leadforce_demo_mode';
const LOCAL_OPERATOR_UID = 'local_operator';

/** Each signed-in identity gets its own workspace slot; the anonymous operator keeps the legacy key. */
function localWorkspaceStorageKey(uid: string): string {
  return uid === LOCAL_OPERATOR_UID ? LOCAL_DATA_STORAGE_KEY : `${LOCAL_DATA_STORAGE_KEY}:${uid}`;
}

interface PersistedLocalWorkspace {
  workspace: WorkspaceConfig;
  clients: ClientRecord[];
  signals: SignalRecord[];
  contacts: ContactRecord[];
  tasks: TaskRecord[];
  sequences: SequenceRecord[];
  inquiries: InquiryRecord[];
  landingPages: LandingPageRecord[];
  appointments: AppointmentRecord[];
  invoices: InvoiceRecord[];
  expenses: ExpenseRecord[];
}

function createEmptyLocalWorkspace(): PersistedLocalWorkspace {
  return {
    workspace: {
      id: 'local_operator',
      ownerId: 'local_operator',
      operatorName: 'Workspace Operator',
      operatorEmail: '',
      workforceActive: true,
      seeded: false,
      neonEndpointLabel: 'Neon PostgreSQL Adapter',
      workerEndpointLabel: 'Cloudflare Workers + AI',
    },
    clients: [],
    signals: [],
    contacts: [],
    tasks: [],
    sequences: [],
    inquiries: [],
    landingPages: [],
    appointments: [],
    invoices: [],
    expenses: [],
  };
}

function readLocalModeFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.sessionStorage.removeItem(LEGACY_DEMO_STORAGE_KEY);
    return window.localStorage.getItem(LOCAL_MODE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeLocalModeFlag(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(LEGACY_DEMO_STORAGE_KEY);
    if (enabled) {
      window.localStorage.setItem(LOCAL_MODE_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(LOCAL_MODE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted browser contexts
  }
}

function readPersistedLocalWorkspace(uid: string = LOCAL_OPERATOR_UID): PersistedLocalWorkspace {
  const empty = createEmptyLocalWorkspace();
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(localWorkspaceStorageKey(uid));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<PersistedLocalWorkspace>;
    return {
      workspace: parsed.workspace ?? empty.workspace,
      clients: Array.isArray(parsed.clients) ? parsed.clients : [],
      signals: Array.isArray(parsed.signals) ? parsed.signals : [],
      contacts: Array.isArray(parsed.contacts) ? parsed.contacts : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      sequences: Array.isArray(parsed.sequences) ? parsed.sequences : [],
      inquiries: Array.isArray(parsed.inquiries) ? parsed.inquiries : [],
      landingPages: Array.isArray(parsed.landingPages) ? parsed.landingPages : [],
      appointments: Array.isArray(parsed.appointments) ? parsed.appointments : [],
      invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
    };
  } catch {
    return empty;
  }
}

function writePersistedLocalWorkspace(uid: string, data: PersistedLocalWorkspace): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(localWorkspaceStorageKey(uid), JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function createLocalUser(): User {
  return {
    uid: LOCAL_OPERATOR_UID,
    displayName: 'Workspace Operator',
    email: '',
  } as User;
}

function omitId<T extends { id: string }>(record: T): Omit<T, 'id'> {
  const copy: Record<string, unknown> = { ...record };
  delete copy.id;
  return copy as Omit<T, 'id'>;
}

function formatFirestoreErrorMessage(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): string {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const target = path || operationType;

  if (auth.currentUser && !auth.currentUser.emailVerified) {
    return 'Firestore access requires a verified email address. Verify your account or open the Local Workspace.';
  }
  if (code === 'permission-denied' || /permission[_-\s]?denied/i.test(rawMessage)) {
    return `Firestore permission denied (${target}). Check security rules or switch to Local Workspace.`;
  }
  if (code === 'unavailable' || /offline|unavailable|network/i.test(rawMessage)) {
    return `Firestore is currently offline or unreachable (${target}).`;
  }
  return `Firestore ${operationType} failed (${target}): ${rawMessage}`;
}

async function dispatchWorkerSync(action: string, entity: string, summary: string) {
  try {
    await fetch('/api/workers/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, entity, summary }),
    });
  } catch {
    // Non-blocking worker mirror call
  }
}

export function CrmProvider({ children }: { children: React.ReactNode }) {
  const [isLocalMode, setIsLocalMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    // Dev-only shortcut: a crafted link must not flip a production build into local mode.
    const autostart =
      import.meta.env.DEV && new URLSearchParams(window.location.search).get('autostart') === '1';
    if (autostart) {
      writeLocalModeFlag(true);
      return true;
    }
    return readLocalModeFlag();
  });

  const [authReady, setAuthReady] = useState<boolean>(isLocalMode);
  const [user, setUser] = useState<User | null>(() => (isLocalMode ? createLocalUser() : null));
  const [loadingData, setLoadingData] = useState(false);
  const [actionBusy] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    tone: 'info' | 'error' | 'success';
    text: string;
  } | null>(null);

  const initialLocal = useMemo(() => {
    if (!isLocalMode) return null;
    return readPersistedLocalWorkspace();
    // Only load initial persisted local workspace once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [workspace, setWorkspace] = useState<WorkspaceConfig | null>(initialLocal?.workspace ?? null);
  const [clients, setClients] = useState<ClientRecord[]>(initialLocal?.clients ?? []);
  const [signals, setSignals] = useState<SignalRecord[]>(initialLocal?.signals ?? []);
  const [contacts, setContacts] = useState<ContactRecord[]>(initialLocal?.contacts ?? []);
  const [tasks, setTasks] = useState<TaskRecord[]>(initialLocal?.tasks ?? []);
  const [sequences, setSequences] = useState<SequenceRecord[]>(initialLocal?.sequences ?? []);
  const [inquiries, setInquiries] = useState<InquiryRecord[]>(initialLocal?.inquiries ?? []);
  const [landingPages, setLandingPages] = useState<LandingPageRecord[]>(
    initialLocal?.landingPages ?? [],
  );
  const [appointments, setAppointments] = useState<AppointmentRecord[]>(
    initialLocal?.appointments ?? [],
  );
  const [invoices, setInvoices] = useState<InvoiceRecord[]>(initialLocal?.invoices ?? []);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(initialLocal?.expenses ?? []);

  const [integrations, setIntegrations] = useState<IntegrationHealthItem[]>([]);
  const [integrationsCheckedAt, setIntegrationsCheckedAt] = useState<string | null>(null);
  const [neonSummary, setNeonSummary] = useState<CrmContextValue['neonSummary']>({
    configured: false,
    totalLeads: 0,
    verifiedLeads: 0,
    districts: [],
    runs: [],
  });

  const [activeRoute, setActiveRoute] = useState<NavRoute>(() => {
    if (typeof window === 'undefined') return 'dashboard';
    const r = new URLSearchParams(window.location.search).get('route') as NavRoute | null;
    return r || 'dashboard';
  });
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<DrawerSelection>(null);
  const [commandOpen, setCommandOpen] = useState(false);

  const clearBanner = useCallback(() => setBannerMessage(null), []);

  const clearWorkspaceData = useCallback(() => {
    setWorkspace(null);
    setClients([]);
    setSignals([]);
    setContacts([]);
    setTasks([]);
    setSequences([]);
    setInquiries([]);
    setLandingPages([]);
    setAppointments([]);
    setInvoices([]);
    setExpenses([]);
    setSelectedClientId(null);
    setDrawer(null);
  }, []);

  const reportFirestoreError = useCallback(
    (error: unknown, operationType: OperationType, path: string | null) => {
      const errInfo = {
        error: error instanceof Error ? error.message : String(error),
        authInfo: {
          userId: auth.currentUser?.uid,
          email: auth.currentUser?.email,
          emailVerified: auth.currentUser?.emailVerified,
          isAnonymous: auth.currentUser?.isAnonymous,
          tenantId: auth.currentUser?.tenantId,
          providerInfo:
            auth.currentUser?.providerData?.map((provider) => ({
              providerId: provider.providerId,
              email: provider.email,
            })) || [],
        },
        operationType,
        path,
      };
      console.error('Firestore Error:', JSON.stringify(errInfo));
      setBannerMessage({
        tone: 'error',
        text: formatFirestoreErrorMessage(error, operationType, path),
      });
    },
    [],
  );

  const refreshIntegrationHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/integrations/health');
      if (!res.ok) return;
      const data = (await res.json()) as { checkedAt: string; items: IntegrationHealthItem[] };
      setIntegrations(data.items || []);
      setIntegrationsCheckedAt(data.checkedAt || null);
    } catch {
      // Ignore transient network failures for status probe
    }
  }, []);

  const syncNeonLeads = useCallback(async () => {
    try {
      const res = await fetch('/api/leads?limit=250');
      if (!res.ok) return;
      const data = (await res.json()) as {
        configured?: boolean;
        totalLeads?: number;
        verifiedLeads?: number;
        districts?: Array<{ district: string; state: string; totalLeads: number; verifiedLeads: number }>;
        leads?: Array<{
          id: string;
          name: string;
          email: string;
          email_status: string | null;
          status: string | null;
          state: string | null;
          employer: string | null;
          audience: string | null;
          signal: string | null;
          source_url: string | null;
          job_title: string | null;
          source_list: string | null;
          created_at: string | null;
        }>;
        runs?: Array<{
          scraper_run_id: string;
          client_id: string;
          delivered_count: number;
          manual_review_count: number;
          rejected_count: number;
          received_at: string;
        }>;
      };

      const configured = Boolean(data.configured);
      const districts = Array.isArray(data.districts) ? data.districts : [];
      const runs = Array.isArray(data.runs) ? data.runs : [];
      const leads = Array.isArray(data.leads) ? data.leads : [];

      setNeonSummary({
        configured,
        totalLeads: data.totalLeads ?? leads.length,
        verifiedLeads: data.verifiedLeads ?? 0,
        districts,
        runs,
      });

      if (!configured || leads.length === 0) {
        return;
      }

      const ownerId = user?.uid || 'local_operator';
      const sourceGroups = new Map<string, { label: string; state: string; audience: string; count: number }>();
      for (const lead of leads) {
        const key = (lead.source_list || 'neon_leads').trim();
        const existing = sourceGroups.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          sourceGroups.set(key, {
            label: key,
            state: lead.state || 'US',
            audience: lead.audience || 'Outbound',
            count: 1,
          });
        }
      }

      const neonClients: ClientRecord[] = Array.from(sourceGroups.entries()).map(([key, meta]) => ({
        id: `neon_src_${sanitizeSlug(key)}`,
        ownerId,
        name: key.replace(/_/g, ' '),
        company: `${meta.audience} · ${meta.state}`,
        role: 'Neon Lead Stream',
        email: '',
        retainerMonthly: 0,
        targetBookings: 0,
        pipelineValue: 0,
        replyRate: 0,
        status: 'Active',
        district: districts[0]?.district || meta.state,
      }));

      const neonContacts: ContactRecord[] = leads.map((lead) => {
        const parts = (lead.name || '').trim().split(/\s+/).filter(Boolean);
        const firstName = parts[0] || lead.email.split('@')[0] || 'Contact';
        const lastName = parts.slice(1).join(' ') || '';
        const sourceKey = (lead.source_list || 'neon_leads').trim();
        const verified = ['valid', 'verified'].includes((lead.email_status || '').toLowerCase());
        const upperStatus = (lead.status || '').toUpperCase();
        const stage: ContactStage =
          upperStatus === 'BOOKED'
            ? 'Booked'
            : upperStatus === 'REPLIED'
            ? 'Replied'
            : upperStatus === 'NURTURE' || upperStatus === 'SEQUENCED'
            ? 'Sequenced'
            : verified
            ? 'Qualified'
            : 'Signal Detected';
        const districtLabel = lead.employer
          ? lead.state
            ? `${lead.employer} (${lead.state})`
            : lead.employer
          : lead.state || 'Unassigned';

        return {
          id: `neon_lead_${lead.id}`,
          ownerId,
          clientId: `neon_src_${sanitizeSlug(sourceKey)}`,
          firstName,
          lastName,
          email: lead.email,
          company: lead.employer || 'Unassigned District',
          title: lead.job_title || lead.audience || 'Educator',
          district: districtLabel,
          stage,
          dealValue: 0,
          verified,
          notes: [
            lead.source_list ? `List: ${lead.source_list}` : '',
            lead.source_url ? `Source: ${lead.source_url}` : '',
            lead.signal ? `Signal: ${lead.signal}` : '',
          ]
            .filter(Boolean)
            .join(' · '),
          lastActivity: lead.created_at ? lead.created_at.slice(0, 10) : 'Synced from Neon',
        };
      });

      const runTasks: TaskRecord[] = runs
        .filter((run) => run.manual_review_count > 0)
        .map((run) => ({
          id: `neon_run_review_${sanitizeSlug(run.scraper_run_id)}`,
          ownerId,
          clientId: run.client_id || 'agency',
          title: `Review ${run.manual_review_count} held lead(s) from scraper run ${run.scraper_run_id}`,
          description: `Delivered ${run.delivered_count} leads; ${run.manual_review_count} queued for manual review and ${run.rejected_count} rejected.`,
          category: 'Leads',
          priority: 'High',
          status: 'Pending',
          dueLabel: run.received_at ? run.received_at.slice(0, 10) : 'Today',
          targetRoute: 'contacts',
          requiresApproval: true,
        }));

      setClients((prev) => [
        ...prev.filter((c) => !c.id.startsWith('neon_src_')),
        ...neonClients,
      ]);
      setContacts((prev) => [
        ...prev.filter((c) => !c.id.startsWith('neon_lead_')),
        ...neonContacts,
      ]);
      if (runTasks.length > 0) {
        setTasks((prev) => [
          ...prev.filter((t) => !t.id.startsWith('neon_run_review_')),
          ...runTasks,
        ]);
      }
    } catch {
      // Ignore transient network failures
    }
  }, [user?.uid]);

  useEffect(() => {
    let active = true;
    const checkCloudflareAccess = async () => {
      try {
        const res = await fetch('/api/auth/me');
        if (!res.ok) return;
        const data = (await res.json()) as {
          authenticated?: boolean;
          source?: string;
          email?: string;
          name?: string;
          userUuid?: string;
        };
        if (!active || !data.authenticated || !data.email) return;
        const displayName = data.name?.trim() || data.email.split('@')[0] || 'Access Operator';
        const uid = data.userUuid?.trim() || `cf_access_${sanitizeSlug(data.email)}`;
        const local = readPersistedLocalWorkspace(uid);
        writeLocalModeFlag(true);
        setIsLocalMode(true);
        setUser({
          uid,
          displayName,
          email: data.email,
        } as User);
        setWorkspace({
          ...local.workspace,
          id: uid,
          ownerId: uid,
          operatorName: displayName,
          operatorEmail: data.email,
        });
        setClients(local.clients);
        setSignals(local.signals);
        setContacts(local.contacts);
        setTasks(local.tasks);
        setSequences(local.sequences);
        setInquiries(local.inquiries);
        setLandingPages(local.landingPages);
        setAppointments(local.appointments);
        setInvoices(local.invoices);
        setExpenses(local.expenses);
        setAuthReady(true);
        setLoadingData(false);
      } catch {
        // Not behind Cloudflare Access or offline
      }
    };
    void checkCloudflareAccess();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    void refreshIntegrationHealth();
  }, [refreshIntegrationHealth]);

  useEffect(() => {
    if (!user) return;
    void syncNeonLeads();
  }, [user, syncNeonLeads]);

  useEffect(() => {
    if (isLocalMode) return;
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, [isLocalMode]);

  const loadSecondaryCollections = useCallback(
    async (uid: string) => {
      try {
        const [inqSnap, lpSnap, aptSnap, invSnap, expSnap] = await Promise.all([
          getDocs(query(collection(db, 'inquiries'), where('ownerId', '==', uid), limit(50))),
          getDocs(query(collection(db, 'landingPages'), where('ownerId', '==', uid), limit(50))),
          getDocs(query(collection(db, 'appointments'), where('ownerId', '==', uid), limit(50))),
          getDocs(query(collection(db, 'invoices'), where('ownerId', '==', uid), limit(50))),
          getDocs(query(collection(db, 'expenses'), where('ownerId', '==', uid), limit(50))),
        ]);

        setInquiries(inqSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InquiryRecord, 'id'>) })));
        setLandingPages(lpSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LandingPageRecord, 'id'>) })));
        setAppointments(aptSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppointmentRecord, 'id'>) })));
        setInvoices(invSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InvoiceRecord, 'id'>) })));
        setExpenses(expSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseRecord, 'id'>) })));
      } catch (error) {
        reportFirestoreError(error, OperationType.LIST, 'secondary_collections');
        setLoadingData(false);
      }
    },
    [reportFirestoreError],
  );

  useEffect(() => {
    if (isLocalMode) return;
    if (!authReady) return;
    if (!user) {
      clearWorkspaceData();
      setLoadingData(false);
      return;
    }

    const uid = user.uid;
    let active = true;
    setLoadingData(true);

    const ensureWorkspace = async () => {
      try {
        const wsRef = doc(db, 'workspaces', uid);
        const snap = await getDoc(wsRef);
        if (!snap.exists()) {
          await setDoc(wsRef, {
            ownerId: uid,
            operatorName: clampText(user.displayName || 'Agency Operator', 120, 'Agency Operator'),
            operatorEmail: clampText(user.email || 'operator@leadforce.io', 160, 'operator@leadforce.io'),
            workforceActive: true,
            seeded: false,
            neonEndpointLabel: 'Primary Firestore + Neon Adapter',
            workerEndpointLabel: 'Express Edge Adapter',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        if (active) {
          const refreshed = await getDoc(wsRef);
          if (active && refreshed.exists()) {
            setWorkspace({
              id: refreshed.id,
              ...(refreshed.data() as Omit<WorkspaceConfig, 'id'>),
            });
          }
        }
      } catch (error) {
        if (active) {
          reportFirestoreError(error, OperationType.GET, `workspaces/${uid}`);
          setLoadingData(false);
        }
      }
    };

    void ensureWorkspace();
    void loadSecondaryCollections(uid);

    const unsubWorkspace = onSnapshot(
      doc(db, 'workspaces', uid),
      (snap) => {
        if (!active) return;
        if (snap.exists()) {
          setWorkspace({ id: snap.id, ...(snap.data() as Omit<WorkspaceConfig, 'id'>) });
        }
      },
      (err) => {
        if (!active) return;
        reportFirestoreError(err, OperationType.GET, `workspaces/${uid}`);
        setLoadingData(false);
      },
    );

    const unsubClients = onSnapshot(
      query(collection(db, 'clients'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        if (!active) return;
        setClients(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ClientRecord, 'id'>) })));
        setLoadingData(false);
      },
      (err) => {
        if (!active) return;
        reportFirestoreError(err, OperationType.LIST, 'clients');
        setLoadingData(false);
      },
    );

    const unsubSignals = onSnapshot(
      query(collection(db, 'signals'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        if (!active) return;
        setSignals(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SignalRecord, 'id'>) })));
      },
      (err) => {
        if (!active) return;
        reportFirestoreError(err, OperationType.LIST, 'signals');
        setLoadingData(false);
      },
    );

    const unsubContacts = onSnapshot(
      query(collection(db, 'contacts'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        if (!active) return;
        setContacts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ContactRecord, 'id'>) })));
      },
      (err) => {
        if (!active) return;
        reportFirestoreError(err, OperationType.LIST, 'contacts');
        setLoadingData(false);
      },
    );

    const unsubTasks = onSnapshot(
      query(collection(db, 'tasks'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        if (!active) return;
        setTasks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TaskRecord, 'id'>) })));
      },
      (err) => {
        if (!active) return;
        reportFirestoreError(err, OperationType.LIST, 'tasks');
        setLoadingData(false);
      },
    );

    const unsubSequences = onSnapshot(
      query(collection(db, 'sequences'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        if (!active) return;
        setSequences(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SequenceRecord, 'id'>) })));
      },
      (err) => {
        if (!active) return;
        reportFirestoreError(err, OperationType.LIST, 'sequences');
        setLoadingData(false);
      },
    );

    return () => {
      active = false;
      unsubWorkspace();
      unsubClients();
      unsubSignals();
      unsubContacts();
      unsubTasks();
      unsubSequences();
    };
  }, [isLocalMode, authReady, user, loadSecondaryCollections, clearWorkspaceData, reportFirestoreError]);

  const navigate = useCallback((route: NavRoute, clientId: string | null = null) => {
    setActiveRoute(route);
    setSelectedClientId(clientId);
  }, []);

  const openDrawer = useCallback((selection: DrawerSelection) => {
    setDrawer(selection);
  }, []);

  const enterLocalWorkspace = useCallback(() => {
    const local = readPersistedLocalWorkspace();
    writeLocalModeFlag(true);
    setIsLocalMode(true);
    setUser(createLocalUser());
    setWorkspace(local.workspace);
    setClients(local.clients);
    setSignals(local.signals);
    setContacts(local.contacts);
    setTasks(local.tasks);
    setSequences(local.sequences);
    setInquiries(local.inquiries);
    setLandingPages(local.landingPages);
    setAppointments(local.appointments);
    setInvoices(local.invoices);
    setExpenses(local.expenses);
    setSelectedClientId(null);
    setDrawer(null);
    setActiveRoute('dashboard');
    setBannerMessage(null);
    setAuthReady(true);
    setLoadingData(false);
  }, []);

  useEffect(() => {
    if (!isLocalMode || !workspace || !user) return;
    writePersistedLocalWorkspace(user.uid, {
      workspace,
      clients: clients.filter((c) => !c.id.startsWith('neon_src_')),
      signals,
      contacts: contacts.filter((c) => !c.id.startsWith('neon_lead_')),
      tasks: tasks.filter((t) => !t.id.startsWith('neon_run_review_')),
      sequences,
      inquiries,
      landingPages,
      appointments,
      invoices,
      expenses,
    });
  }, [
    isLocalMode,
    user,
    workspace,
    clients,
    signals,
    contacts,
    tasks,
    sequences,
    inquiries,
    landingPages,
    appointments,
    invoices,
    expenses,
  ]);

  const signInWithGoogle = useCallback(async () => {
    try {
      setBannerMessage(null);
      writeLocalModeFlag(false);
      if (isLocalMode) {
        setIsLocalMode(false);
        setUser(null);
        clearWorkspaceData();
      }
      const credential = await signInWithPopup(auth, googleProvider);
      setUser(credential.user);
      setAuthReady(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in cancelled or failed.';
      setBannerMessage({ tone: 'error', text: msg });
    }
  }, [isLocalMode, clearWorkspaceData]);

  const logout = useCallback(async () => {
    writeLocalModeFlag(false);
    setIsLocalMode(false);
    setUser(null);
    clearWorkspaceData();
    setActiveRoute('dashboard');
    setBannerMessage(null);
    setLoadingData(false);
    setAuthReady(true);
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sign-out failed.';
        setBannerMessage({ tone: 'error', text: msg });
      }
    }
  }, [clearWorkspaceData]);

  const toggleWorkforce = useCallback(async () => {
    if (!user || !workspace) return;
    const nextValue = !workspace.workforceActive;
    if (isLocalMode) {
      setWorkspace((prev) => (prev ? { ...prev, workforceActive: nextValue } : prev));
      return;
    }
    try {
      await updateDoc(doc(db, 'workspaces', user.uid), {
        workforceActive: nextValue,
        updatedAt: serverTimestamp(),
      });
      void dispatchWorkerSync('workforce_toggle', 'workspace', nextValue ? 'Workforce active' : 'Workforce paused');
    } catch (error) {
      reportFirestoreError(error, OperationType.UPDATE, `workspaces/${user.uid}`);
    }
  }, [isLocalMode, user, workspace, reportFirestoreError]);

  const updateWorkspaceLabels = useCallback(
    async (neonLabel: string, workerLabel: string) => {
      if (!user) return;
      if (isLocalMode) {
        setWorkspace((prev) =>
          prev
            ? {
                ...prev,
                neonEndpointLabel: clampText(neonLabel, 160, 'Primary Firestore + Neon Adapter'),
                workerEndpointLabel: clampText(workerLabel, 160, 'Express Edge Adapter'),
              }
            : prev,
        );
        setBannerMessage({ tone: 'success', text: 'Saved workspace infrastructure labels.' });
        return;
      }
      try {
        await updateDoc(doc(db, 'workspaces', user.uid), {
          neonEndpointLabel: clampText(neonLabel, 160, 'Primary Firestore + Neon Adapter'),
          workerEndpointLabel: clampText(workerLabel, 160, 'Express Edge Adapter'),
          updatedAt: serverTimestamp(),
        });
        setBannerMessage({ tone: 'success', text: 'Saved workspace infrastructure labels.' });
      } catch (error) {
        reportFirestoreError(error, OperationType.UPDATE, `workspaces/${user.uid}`);
      }
    },
    [isLocalMode, user, reportFirestoreError],
  );

  const updateContact = useCallback(async (contactId: string, patch: Partial<ContactRecord>) => {
    const cleanPatch: Record<string, unknown> = {
      lastActivity: 'Just now',
      updatedAt: serverTimestamp(),
    };
    if (typeof patch.firstName === 'string') cleanPatch.firstName = clampText(patch.firstName, 80, 'Contact');
    if (typeof patch.lastName === 'string') cleanPatch.lastName = clampText(patch.lastName, 80, 'Lead');
    if (typeof patch.email === 'string') cleanPatch.email = clampText(patch.email, 160, 'lead@company.com');
    if (typeof patch.company === 'string') cleanPatch.company = clampText(patch.company, 140, 'Company');
    if (typeof patch.title === 'string') cleanPatch.title = clampText(patch.title, 120, 'Executive');
    if (typeof patch.district === 'string') cleanPatch.district = clampText(patch.district, 100, 'North America Enterprise');
    if (typeof patch.dealValue === 'number') cleanPatch.dealValue = clampNonNegativeNumber(patch.dealValue, 0);
    if (patch.stage) cleanPatch.stage = patch.stage;
    if (typeof patch.verified === 'boolean') cleanPatch.verified = patch.verified;
    if (typeof patch.notes === 'string') cleanPatch.notes = patch.notes.slice(0, 1000);

    if (isLocalMode) {
      setContacts((prev) =>
        prev.map((c) => (c.id === contactId ? { ...c, ...patch, lastActivity: 'Just now' } : c)),
      );
      return;
    }

    try {
      await updateDoc(doc(db, 'contacts', contactId), cleanPatch);
      void dispatchWorkerSync('contact_updated', 'contact', contactId);
    } catch (error) {
      reportFirestoreError(error, OperationType.UPDATE, `contacts/${contactId}`);
    }
  }, [isLocalMode, reportFirestoreError]);

  const createContact = useCallback(
    async (input: {
      clientId: string;
      firstName: string;
      lastName: string;
      email: string;
      company: string;
      title: string;
      district: string;
      stage: ContactStage;
      dealValue: number;
    }) => {
      if (!user) return;
      const id = generateDocId('cnt');
      const record: ContactRecord = {
        id,
        ownerId: user.uid,
        clientId: input.clientId,
        firstName: clampText(input.firstName, 80, 'New'),
        lastName: clampText(input.lastName, 80, 'Contact'),
        email: clampText(input.email, 160, ''),
        company: clampText(input.company, 140, 'Unnamed Company'),
        title: clampText(input.title, 120, 'VP Revenue'),
        district: clampText(input.district, 100, 'North America Enterprise'),
        stage: input.stage,
        dealValue: clampNonNegativeNumber(input.dealValue, 0),
        verified: false,
        notes: '',
        lastActivity: 'Added just now',
      };
      if (isLocalMode) {
        setContacts((prev) => [record, ...prev]);
        setBannerMessage({ tone: 'success', text: `Added ${input.firstName} ${input.lastName} to Contacts.` });
        return;
      }
      try {
        await setDoc(doc(db, 'contacts', id), {
          ownerId: record.ownerId,
          clientId: record.clientId,
          firstName: record.firstName,
          lastName: record.lastName,
          email: record.email,
          company: record.company,
          title: record.title,
          district: record.district,
          stage: record.stage,
          dealValue: record.dealValue,
          verified: false,
          notes: '',
          lastActivity: 'Added just now',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setBannerMessage({ tone: 'success', text: `Added ${input.firstName} ${input.lastName} to Contacts.` });
      } catch (error) {
        reportFirestoreError(error, OperationType.CREATE, `contacts/${id}`);
      }
    },
    [isLocalMode, user, reportFirestoreError],
  );

  const deleteContact = useCallback(async (contactId: string) => {
    if (isLocalMode) {
      setContacts((prev) => prev.filter((c) => c.id !== contactId));
      setDrawer(null);
      setBannerMessage({ tone: 'info', text: 'Contact removed from workspace.' });
      return;
    }
    try {
      await deleteDoc(doc(db, 'contacts', contactId));
      setDrawer(null);
      setBannerMessage({ tone: 'info', text: 'Contact removed from workspace.' });
    } catch (error) {
      reportFirestoreError(error, OperationType.DELETE, `contacts/${contactId}`);
    }
  }, [isLocalMode, reportFirestoreError]);

  const updateSignalStatus = useCallback(async (signalId: string, status: SignalStatus) => {
    if (isLocalMode) {
      setSignals((prev) => prev.map((s) => (s.id === signalId ? { ...s, status } : s)));
      return;
    }
    try {
      await updateDoc(doc(db, 'signals', signalId), {
        status,
        updatedAt: serverTimestamp(),
      });
      void dispatchWorkerSync('signal_status', 'signal', `${signalId}:${status}`);
    } catch (error) {
      reportFirestoreError(error, OperationType.UPDATE, `signals/${signalId}`);
    }
  }, [isLocalMode, reportFirestoreError]);

  const convertSignalToContact = useCallback(
    async (signal: SignalRecord) => {
      if (!user) return;
      const contactId = generateDocId('cnt');
      const newContact: ContactRecord = {
        id: contactId,
        ownerId: user.uid,
        clientId: signal.clientId,
        firstName: 'Decision',
        lastName: 'Maker',
        email: `revenue@${signal.company.toLowerCase().replace(/[^a-z0-9]/g, '') || 'prospect'}.com`,
        company: clampText(signal.company, 140, 'Target Account'),
        title: 'VP of Revenue',
        district: clampText(signal.district, 100, 'North America Enterprise'),
        stage: 'Qualified',
        dealValue: 45000,
        verified: true,
        notes: clampText(`Converted from buying signal: ${signal.title}`, 1000),
        lastActivity: 'Converted from signal',
      };
      if (isLocalMode) {
        setSignals((prev) => prev.map((s) => (s.id === signal.id ? { ...s, status: 'Converted' } : s)));
        setContacts((prev) => [newContact, ...prev]);
        setBannerMessage({
          tone: 'success',
          text: `Signal converted into qualified contact for ${signal.company}.`,
        });
        return;
      }
      try {
        await updateDoc(doc(db, 'signals', signal.id), {
          status: 'Converted',
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'contacts', contactId), {
          ...omitId(newContact),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setBannerMessage({
          tone: 'success',
          text: `Signal converted into qualified contact for ${signal.company}.`,
        });
      } catch (error) {
        reportFirestoreError(error, OperationType.WRITE, `signals/${signal.id}`);
      }
    },
    [isLocalMode, user, reportFirestoreError],
  );

  const createSignal = useCallback(
    async (input: {
      clientId: string;
      title: string;
      company: string;
      district: string;
      category: SignalCategory;
      confidence: number;
      summary: string;
    }) => {
      if (!user) return;
      const id = generateDocId('sig');
      const record: SignalRecord = {
        id,
        ownerId: user.uid,
        clientId: input.clientId,
        title: clampText(input.title, 180, 'New Buying Signal'),
        company: clampText(input.company, 140, 'Target Corp'),
        district: clampText(input.district, 100, 'North America Enterprise'),
        category: input.category,
        confidence: clampPercentage(input.confidence, 85),
        summary: clampText(input.summary, 500, ''),
        status: 'New',
        detectedLabel: 'Just now',
      };
      if (isLocalMode) {
        setSignals((prev) => [record, ...prev]);
        setBannerMessage({ tone: 'success', text: `Logged buying signal for ${input.company}.` });
        return;
      }
      try {
        await setDoc(doc(db, 'signals', id), {
          ...omitId(record),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setBannerMessage({ tone: 'success', text: `Logged buying signal for ${input.company}.` });
      } catch (error) {
        reportFirestoreError(error, OperationType.CREATE, `signals/${id}`);
      }
    },
    [isLocalMode, user, reportFirestoreError],
  );

  const updateTaskStatus = useCallback(async (taskId: string, status: TaskStatus) => {
    if (isLocalMode) {
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status } : t)));
      return;
    }
    try {
      await updateDoc(doc(db, 'tasks', taskId), {
        status,
        updatedAt: serverTimestamp(),
      });
      void dispatchWorkerSync('task_status', 'task', `${taskId}:${status}`);
    } catch (error) {
      reportFirestoreError(error, OperationType.UPDATE, `tasks/${taskId}`);
    }
  }, [isLocalMode, reportFirestoreError]);

  const createTask = useCallback(
    async (input: {
      clientId: string;
      title: string;
      description: string;
      category: TaskCategory;
      priority: TaskPriority;
      dueLabel: string;
      requiresApproval: boolean;
    }) => {
      if (!user) return;
      const id = generateDocId('tsk');
      const record: TaskRecord = {
        id,
        ownerId: user.uid,
        clientId: input.clientId || 'agency',
        title: clampText(input.title, 180, 'Follow-up task'),
        description: clampText(input.description, 500, ''),
        category: input.category,
        priority: input.priority,
        status: 'Pending',
        dueLabel: clampText(input.dueLabel, 60, 'Today'),
        targetRoute: input.category === 'Signals' ? 'signals' : input.category === 'Campaigns' ? 'sequences' : 'contacts',
        requiresApproval: input.requiresApproval,
      };
      if (isLocalMode) {
        setTasks((prev) => [record, ...prev]);
        setBannerMessage({ tone: 'success', text: `Added "${input.title}" to Today's Work Queue.` });
        return;
      }
      try {
        await setDoc(doc(db, 'tasks', id), {
          ...omitId(record),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setBannerMessage({ tone: 'success', text: `Added "${input.title}" to Today's Work Queue.` });
      } catch (error) {
        reportFirestoreError(error, OperationType.CREATE, `tasks/${id}`);
      }
    },
    [isLocalMode, user, reportFirestoreError],
  );

  const createClient = useCallback(
    async (input: {
      name: string;
      company: string;
      role: string;
      email: string;
      retainerMonthly: number;
      targetBookings: number;
      district: string;
    }) => {
      if (!user) return;
      const id = generateDocId('cli');
      const record: ClientRecord = {
        id,
        ownerId: user.uid,
        name: clampText(input.name, 120, 'New Client'),
        company: clampText(input.company, 140, 'Client Organization'),
        role: clampText(input.role, 100, 'VP Sales'),
        email: clampText(input.email, 160, 'client@company.com'),
        retainerMonthly: clampNonNegativeNumber(input.retainerMonthly, 5000),
        targetBookings: clampNonNegativeNumber(input.targetBookings, 10),
        pipelineValue: 0,
        replyRate: 0,
        status: 'Onboarding',
        district: clampText(input.district, 100, 'North America Enterprise'),
      };
      if (isLocalMode) {
        setClients((prev) => [...prev, record]);
        setBannerMessage({ tone: 'success', text: `Added client account ${input.name}.` });
        return;
      }
      try {
        await setDoc(doc(db, 'clients', id), {
          ...omitId(record),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setBannerMessage({ tone: 'success', text: `Added client account ${input.name}.` });
      } catch (error) {
        reportFirestoreError(error, OperationType.CREATE, `clients/${id}`);
      }
    },
    [isLocalMode, user, reportFirestoreError],
  );

  const updateClientStatus = useCallback(async (clientId: string, status: ClientStatus) => {
    if (isLocalMode) {
      setClients((prev) => prev.map((c) => (c.id === clientId ? { ...c, status } : c)));
      return;
    }
    try {
      await updateDoc(doc(db, 'clients', clientId), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      reportFirestoreError(error, OperationType.UPDATE, `clients/${clientId}`);
    }
  }, [isLocalMode, reportFirestoreError]);

  const updateSequenceStatus = useCallback(async (sequenceId: string, status: SequenceStatus) => {
    if (isLocalMode) {
      setSequences((prev) => prev.map((s) => (s.id === sequenceId ? { ...s, status } : s)));
      return;
    }
    try {
      await updateDoc(doc(db, 'sequences', sequenceId), {
        status,
        updatedAt: serverTimestamp(),
      });
      void dispatchWorkerSync('sequence_status', 'sequence', `${sequenceId}:${status}`);
    } catch (error) {
      reportFirestoreError(error, OperationType.UPDATE, `sequences/${sequenceId}`);
    }
  }, [isLocalMode, reportFirestoreError]);

  const updateSequenceSteps = useCallback(async (sequenceId: string, steps: SequenceStep[]) => {
    if (steps.length === 0 || steps.length > 10) return;
    if (isLocalMode) {
      setSequences((prev) => prev.map((s) => (s.id === sequenceId ? { ...s, steps } : s)));
      return;
    }
    try {
      await updateDoc(doc(db, 'sequences', sequenceId), {
        steps,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      reportFirestoreError(error, OperationType.UPDATE, `sequences/${sequenceId}`);
    }
  }, [isLocalMode, reportFirestoreError]);

  const createSequence = useCallback(
    async (input: { clientId: string; name: string; triggerType: SequenceTrigger }) => {
      if (!user) return;
      const id = generateDocId('seq');
      const record: SequenceRecord = {
        id,
        ownerId: user.uid,
        clientId: input.clientId,
        name: clampText(input.name, 160, 'New Outbound Sequence'),
        triggerType: input.triggerType,
        status: 'Pending Approval',
        enrolledCount: 0,
        replyRate: 0,
        steps: [
          { id: 'step_1', kind: 'Trigger', title: input.triggerType, detail: 'Entry trigger event', delayDays: 0 },
          { id: 'step_2', kind: 'Email', title: 'Initial Outreach', detail: 'Personalized note to {{first_name}}', delayDays: 0 },
          { id: 'step_3', kind: 'Wait', title: 'Wait 3 Days', detail: 'Pause before follow-up', delayDays: 3 },
        ],
      };
      if (isLocalMode) {
        setSequences((prev) => [record, ...prev]);
        setBannerMessage({ tone: 'success', text: `Created sequence "${input.name}" awaiting approval.` });
        return;
      }
      try {
        await setDoc(doc(db, 'sequences', id), {
          ...omitId(record),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setBannerMessage({ tone: 'success', text: `Created sequence "${input.name}" awaiting approval.` });
      } catch (error) {
        reportFirestoreError(error, OperationType.CREATE, `sequences/${id}`);
      }
    },
    [isLocalMode, user, reportFirestoreError],
  );

  const updateInquiry = useCallback(
    async (inquiryId: string, patch: { status?: InquiryStatus; replyDraft?: string }) => {
      if (isLocalMode) {
        setInquiries((prev) =>
          prev.map((i) => (i.id === inquiryId ? { ...i, ...patch } : i)),
        );
        return;
      }
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (patch.status) payload.status = patch.status;
      if (typeof patch.replyDraft === 'string') payload.replyDraft = patch.replyDraft.slice(0, 1000);
      try {
        await updateDoc(doc(db, 'inquiries', inquiryId), payload);
        if (user) await loadSecondaryCollections(user.uid);
      } catch (error) {
        reportFirestoreError(error, OperationType.UPDATE, `inquiries/${inquiryId}`);
      }
    },
    [isLocalMode, user, loadSecondaryCollections, reportFirestoreError],
  );

  const toggleLandingPageStatus = useCallback(
    async (pageId: string, status: LandingPageStatus) => {
      if (isLocalMode) {
        setLandingPages((prev) =>
          prev.map((p) => (p.id === pageId ? { ...p, status } : p)),
        );
        return;
      }
      try {
        await updateDoc(doc(db, 'landingPages', pageId), {
          status,
          updatedAt: serverTimestamp(),
        });
        if (user) await loadSecondaryCollections(user.uid);
      } catch (error) {
        reportFirestoreError(error, OperationType.UPDATE, `landingPages/${pageId}`);
      }
    },
    [isLocalMode, user, loadSecondaryCollections, reportFirestoreError],
  );

  const createLandingPage = useCallback(
    async (input: { clientId: string; title: string; slug: string }) => {
      if (!user) return;
      const id = generateDocId('lp');
      const record: LandingPageRecord = {
        id,
        ownerId: user.uid,
        clientId: input.clientId,
        title: clampText(input.title, 160, 'Campaign Brief'),
        slug: sanitizeSlug(input.slug),
        status: 'Draft',
        visitors: 0,
        conversions: 0,
      };
      if (isLocalMode) {
        setLandingPages((prev) => [record, ...prev]);
        return;
      }
      try {
        await setDoc(doc(db, 'landingPages', id), {
          ...omitId(record),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await loadSecondaryCollections(user.uid);
      } catch (error) {
        reportFirestoreError(error, OperationType.CREATE, `landingPages/${id}`);
      }
    },
    [isLocalMode, user, loadSecondaryCollections, reportFirestoreError],
  );

  const updateAppointmentStatus = useCallback(
    async (appointmentId: string, status: AppointmentStatus) => {
      if (isLocalMode) {
        setAppointments((prev) =>
          prev.map((a) => (a.id === appointmentId ? { ...a, status } : a)),
        );
        return;
      }
      try {
        await updateDoc(doc(db, 'appointments', appointmentId), {
          status,
          updatedAt: serverTimestamp(),
        });
        if (user) await loadSecondaryCollections(user.uid);
      } catch (error) {
        reportFirestoreError(error, OperationType.UPDATE, `appointments/${appointmentId}`);
      }
    },
    [isLocalMode, user, loadSecondaryCollections, reportFirestoreError],
  );

  const markInvoicePaid = useCallback(
    async (invoiceId: string) => {
      if (isLocalMode) {
        setInvoices((prev) =>
          prev.map((inv) => (inv.id === invoiceId ? { ...inv, status: 'Paid' } : inv)),
        );
        return;
      }
      try {
        await updateDoc(doc(db, 'invoices', invoiceId), {
          status: 'Paid',
          updatedAt: serverTimestamp(),
        });
        if (user) await loadSecondaryCollections(user.uid);
      } catch (error) {
        reportFirestoreError(error, OperationType.UPDATE, `invoices/${invoiceId}`);
      }
    },
    [isLocalMode, user, loadSecondaryCollections, reportFirestoreError],
  );

  const createExpense = useCallback(
    async (input: { vendor: string; category: ExpenseCategory; amount: number; period: string }) => {
      if (!user) return;
      const id = generateDocId('exp');
      const record: ExpenseRecord = {
        id,
        ownerId: user.uid,
        vendor: clampText(input.vendor, 120, 'Infrastructure Vendor'),
        category: input.category,
        amount: clampNonNegativeNumber(input.amount, 0),
        period: clampText(input.period, 60, 'December 2026'),
        status: 'Scheduled',
      };
      if (isLocalMode) {
        setExpenses((prev) => [record, ...prev]);
        return;
      }
      try {
        await setDoc(doc(db, 'expenses', id), {
          ...omitId(record),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await loadSecondaryCollections(user.uid);
      } catch (error) {
        reportFirestoreError(error, OperationType.CREATE, `expenses/${id}`);
      }
    },
    [isLocalMode, user, loadSecondaryCollections, reportFirestoreError],
  );

  const markExpensePaid = useCallback(
    async (expenseId: string) => {
      if (isLocalMode) {
        setExpenses((prev) =>
          prev.map((exp) => (exp.id === expenseId ? { ...exp, status: 'Paid' } : exp)),
        );
        return;
      }
      try {
        await updateDoc(doc(db, 'expenses', expenseId), {
          status: 'Paid',
          updatedAt: serverTimestamp(),
        });
        if (user) await loadSecondaryCollections(user.uid);
      } catch (error) {
        reportFirestoreError(error, OperationType.UPDATE, `expenses/${expenseId}`);
      }
    },
    [isLocalMode, user, loadSecondaryCollections, reportFirestoreError],
  );

  const runLocalAgent = useCallback(
    async (
      mode: 'briefing' | 'analyze-signal' | 'analyze-contact' | 'draft-reply',
      context: Record<string, unknown>,
      options?: { previousInteractionId?: string; followUp?: string },
    ) => {
      const res = await fetch('/api/agent/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          context,
          // Only the briefing supports follow-ups, which need the interaction to be stored.
          ...(mode === 'briefing' ? { store: true } : {}),
          ...(options?.previousInteractionId
            ? { previousInteractionId: options.previousInteractionId }
            : {}),
          ...(options?.followUp ? { followUp: options.followUp } : {}),
        }),
      });
      const data = (await res.json()) as {
        summary?: string;
        recommendations?: string[];
        generatedAt?: string;
        provider?: string;
        model?: string;
        api?: string;
        interactionId?: string;
        fallback?: boolean;
        error?: string;
      };
      if (!res.ok) {
        const message = data.error || `Local Agent returned HTTP ${res.status}`;
        setBannerMessage({ tone: 'error', text: message });
        throw new Error(message);
      }
      return {
        summary: data.summary || '',
        recommendations: data.recommendations || [],
        generatedAt: data.generatedAt || new Date().toISOString(),
        provider: data.provider,
        model: data.model,
        api: data.api,
        interactionId: data.interactionId,
        fallback: data.fallback,
      };
    },
    [],
  );

  const scoreLocalRecord = useCallback(
    async (kind: 'signal' | 'contact', context: Record<string, unknown>) => {
      const res = await fetch('/api/agent/score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, context }),
      });
      const data = (await res.json()) as {
        kind?: 'signal' | 'contact';
        provider?: string;
        api?: string;
        model?: string;
        pursueProbability?: number;
        pursueConfidence?: number;
        priority?: 'immediate' | 'nurture' | 'monitor' | 'disqualify';
        priorityConfidence?: number;
        readinessScore?: number;
        readinessMax?: number;
        readinessLabel?: string;
        generatedAt?: string;
        fallback?: boolean;
        error?: string;
      };
      if (!res.ok) {
        const message = data.error || `Decisions API returned HTTP ${res.status}`;
        setBannerMessage({ tone: 'error', text: message });
        throw new Error(message);
      }
      return {
        kind: data.kind || kind,
        provider: data.provider,
        api: data.api || 'decisions-v1beta',
        model: data.model || 'gemini-decision-1',
        pursueProbability: data.pursueProbability ?? 0.5,
        pursueConfidence: data.pursueConfidence ?? 0.5,
        priority: data.priority || 'monitor',
        priorityConfidence: data.priorityConfidence ?? 0.5,
        readinessScore: data.readinessScore ?? 0,
        readinessMax: data.readinessMax ?? 3,
        readinessLabel: data.readinessLabel || '',
        generatedAt: data.generatedAt || new Date().toISOString(),
        fallback: data.fallback,
      };
    },
    [],
  );

  const value = useMemo<CrmContextValue>(
    () => ({
      authReady,
      isLocalMode,
      user,
      loadingData,
      actionBusy,
      bannerMessage,
      clearBanner,
      workspace,
      clients,
      signals,
      contacts,
      tasks,
      sequences,
      inquiries,
      landingPages,
      appointments,
      invoices,
      expenses,
      integrations,
      integrationsCheckedAt,
      neonSummary,
      syncNeonLeads,
      activeRoute,
      selectedClientId,
      drawer,
      commandOpen,
      setCommandOpen,
      navigate,
      openDrawer,
      enterLocalWorkspace,
      signInWithGoogle,
      logout,
      toggleWorkforce,
      updateWorkspaceLabels,
      refreshIntegrationHealth,
      updateContact,
      createContact,
      deleteContact,
      updateSignalStatus,
      convertSignalToContact,
      createSignal,
      updateTaskStatus,
      createTask,
      createClient,
      updateClientStatus,
      updateSequenceStatus,
      updateSequenceSteps,
      createSequence,
      updateInquiry,
      toggleLandingPageStatus,
      createLandingPage,
      updateAppointmentStatus,
      markInvoicePaid,
      createExpense,
      markExpensePaid,
      runLocalAgent,
      scoreLocalRecord,
    }),
    [
      authReady,
      isLocalMode,
      user,
      loadingData,
      actionBusy,
      bannerMessage,
      clearBanner,
      workspace,
      clients,
      signals,
      contacts,
      tasks,
      sequences,
      inquiries,
      landingPages,
      appointments,
      invoices,
      expenses,
      integrations,
      integrationsCheckedAt,
      neonSummary,
      syncNeonLeads,
      activeRoute,
      selectedClientId,
      drawer,
      commandOpen,
      navigate,
      openDrawer,
      enterLocalWorkspace,
      signInWithGoogle,
      logout,
      toggleWorkforce,
      updateWorkspaceLabels,
      refreshIntegrationHealth,
      updateContact,
      createContact,
      deleteContact,
      updateSignalStatus,
      convertSignalToContact,
      createSignal,
      updateTaskStatus,
      createTask,
      createClient,
      updateClientStatus,
      updateSequenceStatus,
      updateSequenceSteps,
      createSequence,
      updateInquiry,
      toggleLandingPageStatus,
      createLandingPage,
      updateAppointmentStatus,
      markInvoicePaid,
      createExpense,
      markExpensePaid,
      runLocalAgent,
      scoreLocalRecord,
    ],
  );

  return <CrmContext.Provider value={value}>{children}</CrmContext.Provider>;
}

export function useCrm(): CrmContextValue {
  const ctx = useContext(CrmContext);
  if (!ctx) {
    throw new Error('useCrm must be used inside CrmProvider');
  }
  return ctx;
}
