import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useCrm } from '../context/CrmContext';
import type { ContactStage, SignalCategory, TaskCategory, TaskPriority } from '../types/crm';

interface NewRecordModalProps {
  kind: 'contact' | 'signal' | 'task' | 'client' | null;
  onClose: () => void;
}

const INPUT_CLASS =
  'w-full px-3 py-2 text-sm bg-[#0D0F12] text-[#F1F4F9] border border-white/[0.10] rounded-[6px] placeholder:text-[#7E8B9B] focus:outline-none focus:border-[#FF5A36]';
const LABEL_CLASS =
  'block font-mono-num text-[10.5px] uppercase tracking-[0.08em] text-[#7E8B9B] mb-1.5';

export function NewRecordModal({ kind, onClose }: NewRecordModalProps) {
  const { clients, createContact, createSignal, createTask, createClient } = useCrm();
  const [activeKind, setActiveKind] = useState<'contact' | 'signal' | 'task' | 'client'>(
    kind || 'contact',
  );

  const defaultClientId = clients[0]?.id || '';
  const [clientId, setClientId] = useState(defaultClientId);

  useEffect(() => {
    if (kind) {
      setActiveKind(kind);
    }
    if (!clientId && defaultClientId) {
      setClientId(defaultClientId);
    }
  }, [kind, defaultClientId, clientId]);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [title, setTitle] = useState('');
  const [district, setDistrict] = useState('North America Enterprise');
  const [stage, setStage] = useState<ContactStage>('Qualified');
  const [dealValue, setDealValue] = useState('45000');

  const [signalTitle, setSignalTitle] = useState('');
  const [signalCategory, setSignalCategory] = useState<SignalCategory>('Hiring');
  const [confidence, setConfidence] = useState('88');
  const [summary, setSummary] = useState('');

  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskCategory, setTaskCategory] = useState<TaskCategory>('Operations');
  const [priority, setPriority] = useState<TaskPriority>('High');
  const [requiresApproval, setRequiresApproval] = useState(false);

  const [clientName, setClientName] = useState('');
  const [clientRole, setClientRole] = useState('VP Revenue');
  const [retainer, setRetainer] = useState('5500');
  const [targetBookings, setTargetBookings] = useState('12');

  const [submitting, setSubmitting] = useState(false);

  if (!kind) return null;

  const effectiveClientId = clientId || defaultClientId;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (activeKind === 'client') {
        await createClient({
          name: clientName,
          company,
          role: clientRole,
          email,
          retainerMonthly: Number(retainer) || 5000,
          targetBookings: Number(targetBookings) || 10,
          district,
        });
      } else if (activeKind === 'contact') {
        if (!effectiveClientId) return;
        await createContact({
          clientId: effectiveClientId,
          firstName,
          lastName,
          email,
          company,
          title,
          district,
          stage,
          dealValue: Number(dealValue) || 0,
        });
      } else if (activeKind === 'signal') {
        if (!effectiveClientId) return;
        await createSignal({
          clientId: effectiveClientId,
          title: signalTitle,
          company,
          district,
          category: signalCategory,
          confidence: Number(confidence) || 85,
          summary,
        });
      } else if (activeKind === 'task') {
        await createTask({
          clientId: effectiveClientId || 'agency',
          title: taskTitle,
          description: taskDesc,
          category: taskCategory,
          priority,
          dueLabel: 'Today',
          requiresApproval,
        });
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/65 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg bg-[#14181D] border border-white/[0.12] rounded-[8px] overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#1B2128] flex items-center justify-between">
          <div className="flex items-center gap-1 p-1 bg-[#0D0F12] border border-white/[0.08] rounded-[6px]">
            {(['contact', 'signal', 'task', 'client'] as const).map((tabKind) => (
              <button
                key={tabKind}
                type="button"
                onClick={() => setActiveKind(tabKind)}
                className={`px-3 py-1 text-xs font-medium rounded-[4px] capitalize cursor-pointer transition-colors ${
                  activeKind === tabKind
                    ? 'bg-[rgba(255,90,54,0.14)] text-[#F1F4F9] border border-[rgba(255,90,54,0.30)]'
                    : 'text-[#7E8B9B] hover:text-[#F1F4F9] border border-transparent'
                }`}
              >
                {tabKind}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#7E8B9B] hover:text-[#F1F4F9] rounded cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4 text-sm">
          {activeKind !== 'client' && (
            <div>
              <label className={LABEL_CLASS}>Client Account</label>
              <select
                value={effectiveClientId}
                onChange={(e) => setClientId(e.target.value)}
                className={INPUT_CLASS}
                required={activeKind !== 'task'}
              >
                {clients.length === 0 && <option value="agency">Agency Operations</option>}
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.company})
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeKind === 'contact' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLASS}>First Name</label>
                  <input
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className={INPUT_CLASS}
                    placeholder="Jordan"
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Last Name</label>
                  <input
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className={INPUT_CLASS}
                    placeholder="Lee"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLASS}>Company</label>
                  <input
                    required
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    className={INPUT_CLASS}
                    placeholder="Meridian AI"
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Title</label>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className={INPUT_CLASS}
                    placeholder="VP Revenue"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLASS}>Work Email</label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={INPUT_CLASS}
                    placeholder="jordan@meridian.ai"
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Est. Deal Value ($)</label>
                  <input
                    type="number"
                    min="0"
                    value={dealValue}
                    onChange={(e) => setDealValue(e.target.value)}
                    className={`${INPUT_CLASS} font-mono-num`}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLASS}>Stage</label>
                  <select
                    value={stage}
                    onChange={(e) => setStage(e.target.value as ContactStage)}
                    className={INPUT_CLASS}
                  >
                    <option value="Signal Detected">Signal Detected</option>
                    <option value="Qualified">Qualified</option>
                    <option value="Sequenced">Sequenced</option>
                    <option value="Replied">Replied</option>
                    <option value="Booked">Booked</option>
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLASS}>District</label>
                  <input
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </>
          )}

          {activeKind === 'signal' && (
            <>
              <div>
                <label className={LABEL_CLASS}>Signal Headline</label>
                <input
                  required
                  value={signalTitle}
                  onChange={(e) => setSignalTitle(e.target.value)}
                  className={INPUT_CLASS}
                  placeholder="Hiring 3 Enterprise Account Executives"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLASS}>Company</label>
                  <input
                    required
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Category</label>
                  <select
                    value={signalCategory}
                    onChange={(e) => setSignalCategory(e.target.value as SignalCategory)}
                    className={INPUT_CLASS}
                  >
                    <option value="Hiring">Hiring</option>
                    <option value="Funding">Funding</option>
                    <option value="Tech Stack">Tech Stack</option>
                    <option value="Expansion">Expansion</option>
                    <option value="Leadership">Leadership</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLASS}>District</label>
                  <input
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Confidence (%)</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={confidence}
                    onChange={(e) => setConfidence(e.target.value)}
                    className={`${INPUT_CLASS} font-mono-num`}
                  />
                </div>
              </div>
              <div>
                <label className={LABEL_CLASS}>Summary</label>
                <textarea
                  rows={2}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            </>
          )}

          {activeKind === 'task' && (
            <>
              <div>
                <label className={LABEL_CLASS}>Queue Task Title</label>
                <input
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  className={INPUT_CLASS}
                  placeholder="Verify Series B list before afternoon launch"
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Description</label>
                <textarea
                  rows={2}
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLASS}>Category</label>
                  <select
                    value={taskCategory}
                    onChange={(e) => setTaskCategory(e.target.value as TaskCategory)}
                    className={INPUT_CLASS}
                  >
                    <option value="Signals">Signals</option>
                    <option value="Leads">Leads</option>
                    <option value="Campaigns">Campaigns</option>
                    <option value="Inquiries">Inquiries</option>
                    <option value="Operations">Operations</option>
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className={INPUT_CLASS}
                  >
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#F1F4F9] cursor-pointer">
                <input
                  type="checkbox"
                  checked={requiresApproval}
                  onChange={(e) => setRequiresApproval(e.target.checked)}
                  className="accent-[#FF5A36]"
                />
                <span>Include in Approvals queue</span>
              </label>
            </>
          )}

          {activeKind === 'client' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLASS}>Client Name</label>
                  <input
                    required
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className={INPUT_CLASS}
                    placeholder="Claire Bennett"
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Company</label>
                  <input
                    required
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    className={INPUT_CLASS}
                    placeholder="LatticeWorks"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLASS}>Role</label>
                  <input
                    required
                    value={clientRole}
                    onChange={(e) => setClientRole(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Email</label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={LABEL_CLASS}>Retainer ($/mo)</label>
                  <input
                    type="number"
                    min="0"
                    value={retainer}
                    onChange={(e) => setRetainer(e.target.value)}
                    className={`${INPUT_CLASS} font-mono-num`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Target Bookings</label>
                  <input
                    type="number"
                    min="1"
                    value={targetBookings}
                    onChange={(e) => setTargetBookings(e.target.value)}
                    className={`${INPUT_CLASS} font-mono-num`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>District</label>
                  <input
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </>
          )}

          <div className="pt-3 border-t border-white/[0.08] flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#7E8B9B] hover:text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] disabled:opacity-50 cursor-pointer transition-colors"
            >
              {submitting ? 'Saving...' : 'Create Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
