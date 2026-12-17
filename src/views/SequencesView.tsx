import { CampaignDesk } from '../components/DistrictFlow';
import React, { useState } from 'react';
import { ArrowDown, Plus } from 'lucide-react';
import { useCrm } from '../context/CrmContext';
import type { SequenceStep, SequenceTrigger } from '../types/crm';

export function SequencesView() {
  const {
    sequences,
    clients,
    updateSequenceStatus,
    updateSequenceSteps,
    createSequence,
  } = useCrm();

  const [selectedId, setSelectedId] = useState<string | null>(sequences[0]?.id || null);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newClientId, setNewClientId] = useState(clients[0]?.id || '');
  const [newTrigger, setNewTrigger] = useState<SequenceTrigger>('Signal Matched');
  const [newStepTitle, setNewStepTitle] = useState('');
  const [newStepDetail, setNewStepDetail] = useState('');

  const clientName = (id: string) => clients.find((c) => c.id === id)?.name || 'Client';
  const activeSeq = sequences.find((s) => s.id === selectedId) || sequences[0] || null;

  const handleCreateSequence = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetClient = newClientId || clients[0]?.id;
    if (!targetClient || !newName.trim()) return;
    await createSequence({
      clientId: targetClient,
      name: newName,
      triggerType: newTrigger,
    });
    setNewName('');
    setShowCreate(false);
  };

  const handleAddStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSeq || !newStepTitle.trim() || activeSeq.steps.length >= 10) return;
    const nextStep: SequenceStep = {
      id: `step_${Date.now().toString(36)}`,
      kind: 'Email',
      title: newStepTitle.trim().slice(0, 80),
      detail: newStepDetail.trim().slice(0, 180) || 'Follow-up touch for {{first_name}}',
      delayDays: 2,
    };
    await updateSequenceSteps(activeSeq.id, [...activeSeq.steps, nextStep]);
    setNewStepTitle('');
    setNewStepDetail('');
  };

  const inputClass =
    'w-full px-3 py-1.5 text-sm bg-[#0D0F12] text-[#F1F4F9] border border-white/[0.10] rounded-[6px] placeholder:text-[#454E59] focus:outline-none focus:border-[#FF5A36]';

  return (
    <div className="space-y-6">
      <CampaignDesk />
      <div className="border-b border-white/[0.08] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[2.05rem] font-bold tracking-[-0.03em] leading-[1.1] text-[#F1F4F9]">
            Outbound Sequences
          </h1>
          <p className="text-[13.5px] text-[#7E8B9B] mt-1.5">
            Trigger-to-action campaign workflows with dynamic contact variables
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Sequence</span>
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={(e) => void handleCreateSequence(e)}
          className="bg-[#14181D] border border-white/[0.08] rounded-[8px] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <div>
            <label className="block font-mono-num text-[10.5px] uppercase tracking-[0.08em] text-[#7E8B9B] mb-1.5">
              Sequence Name
            </label>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Q1 Enterprise Executive Touch"
              className={inputClass}
            />
          </div>
          <div>
            <label className="block font-mono-num text-[10.5px] uppercase tracking-[0.08em] text-[#7E8B9B] mb-1.5">
              Client
            </label>
            <select
              value={newClientId || clients[0]?.id || ''}
              onChange={(e) => setNewClientId(e.target.value)}
              className={inputClass}
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-mono-num text-[10.5px] uppercase tracking-[0.08em] text-[#7E8B9B] mb-1.5">
              Trigger
            </label>
            <select
              value={newTrigger}
              onChange={(e) => setNewTrigger(e.target.value as SequenceTrigger)}
              className={inputClass}
            >
              <option value="Signal Matched">Signal Matched</option>
              <option value="Lead Verified">Lead Verified</option>
              <option value="Inbound Reply">Inbound Reply</option>
              <option value="Manual Enroll">Manual Enroll</option>
            </select>
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer transition-colors"
          >
            Create Draft
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.08] bg-[#1B2128]">
            <p className="font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
              Campaign Workflows
            </p>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {sequences.map((seq) => {
              const selected = activeSeq?.id === seq.id;
              return (
                <button
                  key={seq.id}
                  type="button"
                  onClick={() => setSelectedId(seq.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    selected ? 'bg-[rgba(255,90,54,0.10)]' : 'hover:bg-[#1B2128]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-[#F1F4F9] truncate">{seq.name}</p>
                    <span
                      className={`font-mono-num text-[11px] font-medium shrink-0 ${
                        seq.status === 'Active'
                          ? 'text-emerald-400'
                          : seq.status === 'Pending Approval'
                          ? 'text-amber-400'
                          : 'text-[#7E8B9B]'
                      }`}
                    >
                      {seq.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#7E8B9B] mt-1">
                    {clientName(seq.clientId)} · {seq.enrolledCount} enrolled ·{' '}
                    <span className="font-mono-num">{seq.replyRate}%</span> reply
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-2 bg-[#14181D] border border-white/[0.08] rounded-[8px] p-6">
          {!activeSeq ? (
            <p className="text-sm text-[#7E8B9B]">
              Create a sequence to inspect its trigger steps.
            </p>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
                <div>
                  <p className="font-mono-num text-[11px] text-[#7E8B9B]">
                    {clientName(activeSeq.clientId)} · Trigger: {activeSeq.triggerType}
                  </p>
                  <h2 className="font-display text-lg font-bold text-[#F1F4F9] mt-0.5">
                    {activeSeq.name}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  {activeSeq.name.startsWith('[Review]') ? <span className="text-xs text-amber-300">Review only · sending disabled</span> : activeSeq.status !== 'Active' && (
                    <button
                      type="button"
                      onClick={() => void updateSequenceStatus(activeSeq.id, 'Active')}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer transition-colors"
                    >
                      {activeSeq.status === 'Pending Approval' ? 'Approve & Launch' : 'Resume'}
                    </button>
                  )}
                  {activeSeq.status === 'Active' && (
                    <button
                      type="button"
                      onClick={() => void updateSequenceStatus(activeSeq.id, 'Paused')}
                      className="px-3.5 py-1.5 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] cursor-pointer transition-colors"
                    >
                      Pause Sequence
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-2 max-w-xl">
                {activeSeq.steps.map((step, idx) => (
                  <div key={step.id} className="flex flex-col items-center">
                    <div className="w-full border border-white/[0.08] rounded-[6px] p-3.5 bg-[#1B2128] flex items-start justify-between gap-4">
                      <div>
                        <p className="font-mono-num text-[10.5px] uppercase tracking-[0.08em] text-[#7E8B9B]">
                          Step {idx + 1} · {step.kind}
                        </p>
                        <p className="text-sm font-semibold text-[#F1F4F9] mt-0.5">{step.title}</p>
                        <p className="whitespace-pre-line text-xs text-slate-300 mt-1">{step.detail}</p>
                      </div>
                      <span className="font-mono-num text-[11px] text-[#7E8B9B] shrink-0">
                        Day {step.delayDays}
                      </span>
                    </div>
                    {idx < activeSeq.steps.length - 1 && (
                      <ArrowDown className="w-4 h-4 text-[#454E59] my-1" />
                    )}
                  </div>
                ))}
              </div>

              {!activeSeq.name.startsWith('[Review]') && activeSeq.steps.length < 10 && (
                <form
                  onSubmit={(e) => void handleAddStep(e)}
                  className="pt-4 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end"
                >
                  <div>
                    <label className="block font-mono-num text-[10.5px] uppercase tracking-[0.08em] text-[#7E8B9B] mb-1.5">
                      Append Step Title
                    </label>
                    <input
                      value={newStepTitle}
                      onChange={(e) => setNewStepTitle(e.target.value)}
                      placeholder="Follow-up Bump"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block font-mono-num text-[10.5px] uppercase tracking-[0.08em] text-[#7E8B9B] mb-1.5">
                      Template / Variable Note
                    </label>
                    <input
                      value={newStepDetail}
                      onChange={(e) => setNewStepDetail(e.target.value)}
                      placeholder="Reference {{company}} Q1 roadmap"
                      className={inputClass}
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-3.5 py-2 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] cursor-pointer transition-colors"
                  >
                    + Add Workflow Step
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
