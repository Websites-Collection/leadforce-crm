export type NavRoute =
  | 'dashboard'
  | 'daily-tasks'
  | 'approvals'
  | 'client-detail'
  | 'signals'
  | 'districts'
  | 'contacts'
  | 'sequences'
  | 'inbox'
  | 'landing-pages'
  | 'appointments'
  | 'reports'
  | 'billing'
  | 'expenses'
  | 'settings';

export type ClientStatus = 'Active' | 'Onboarding' | 'Paused';
export type SignalCategory = 'Hiring' | 'Funding' | 'Tech Stack' | 'Expansion' | 'Leadership';
export type SignalStatus = 'New' | 'Reviewed' | 'Converted' | 'Dismissed';
export type ContactStage = 'Signal Detected' | 'Qualified' | 'Sequenced' | 'Replied' | 'Booked';
export type TaskCategory = 'Signals' | 'Leads' | 'Campaigns' | 'Inquiries' | 'Operations';
export type TaskPriority = 'High' | 'Medium' | 'Low';
export type TaskStatus = 'Pending' | 'In Review' | 'Approved' | 'Completed';
export type SequenceTrigger = 'Signal Matched' | 'Lead Verified' | 'Inbound Reply' | 'Manual Enroll';
export type SequenceStatus = 'Active' | 'Pending Approval' | 'Paused' | 'Draft';
export type InquiryStatus = 'Needs Reply' | 'Replied' | 'Booked' | 'Archived';
export type LandingPageStatus = 'Live' | 'Draft' | 'Paused';
export type AppointmentType = 'Discovery' | 'Demo' | 'Executive Review';
export type AppointmentStatus = 'Confirmed' | 'Rescheduled' | 'Completed' | 'Cancelled';
export type InvoiceStatus = 'Paid' | 'Open' | 'Overdue';
export type ExpenseCategory = 'Infrastructure' | 'Data Enrichment' | 'Sending Infra' | 'Tooling';
export type ExpenseStatus = 'Paid' | 'Scheduled';

export interface SequenceStep {
  id: string;
  kind: 'Trigger' | 'Enrich' | 'Email' | 'Wait' | 'Task';
  title: string;
  detail: string;
  delayDays: number;
}

export interface WorkspaceConfig {
  id: string;
  ownerId: string;
  operatorName: string;
  operatorEmail: string;
  workforceActive: boolean;
  seeded: boolean;
  neonEndpointLabel?: string;
  workerEndpointLabel?: string;
}

export interface ClientRecord {
  id: string;
  ownerId: string;
  name: string;
  company: string;
  role: string;
  email: string;
  avatarUrl?: string;
  retainerMonthly: number;
  targetBookings: number;
  pipelineValue: number;
  replyRate: number;
  status: ClientStatus;
  district: string;
}

export interface SignalRecord {
  id: string;
  ownerId: string;
  clientId: string;
  title: string;
  company: string;
  district: string;
  category: SignalCategory;
  confidence: number;
  summary: string;
  status: SignalStatus;
  detectedLabel: string;
}

export interface ContactRecord {
  id: string;
  ownerId: string;
  clientId: string;
  firstName: string;
  lastName: string;
  email: string;
  company: string;
  title: string;
  district: string;
  stage: ContactStage;
  dealValue: number;
  verified: boolean;
  notes: string;
  lastActivity: string;
}

export interface TaskRecord {
  id: string;
  ownerId: string;
  clientId: string;
  title: string;
  description: string;
  category: TaskCategory;
  priority: TaskPriority;
  status: TaskStatus;
  dueLabel: string;
  targetRoute: string;
  requiresApproval: boolean;
}

export interface SequenceRecord {
  id: string;
  ownerId: string;
  clientId: string;
  name: string;
  triggerType: SequenceTrigger;
  status: SequenceStatus;
  enrolledCount: number;
  replyRate: number;
  steps: SequenceStep[];
}

export interface InquiryRecord {
  id: string;
  ownerId: string;
  clientId: string;
  contactName: string;
  contactEmail: string;
  company: string;
  subject: string;
  snippet: string;
  replyDraft: string;
  status: InquiryStatus;
  receivedLabel: string;
}

export interface LandingPageRecord {
  id: string;
  ownerId: string;
  clientId: string;
  title: string;
  slug: string;
  status: LandingPageStatus;
  visitors: number;
  conversions: number;
}

export interface AppointmentRecord {
  id: string;
  ownerId: string;
  clientId: string;
  prospectName: string;
  company: string;
  scheduledFor: string;
  meetingType: AppointmentType;
  status: AppointmentStatus;
}

export interface InvoiceRecord {
  id: string;
  ownerId: string;
  clientId: string;
  invoiceNumber: string;
  period: string;
  amount: number;
  status: InvoiceStatus;
}

export interface ExpenseRecord {
  id: string;
  ownerId: string;
  vendor: string;
  category: ExpenseCategory;
  amount: number;
  period: string;
  status: ExpenseStatus;
}

export interface IntegrationHealthItem {
  id: 'neon' | 'local-agent' | 'sendly' | 'supabase' | 'cloudflare';
  name: string;
  role: string;
  configured: boolean;
  state: 'Connected' | 'Standby' | 'Error';
  detail: string;
  envVar: string;
}

export type DrawerSelection =
  | { kind: 'contact'; id: string }
  | { kind: 'signal'; id: string }
  | { kind: 'task'; id: string }
  | null;
