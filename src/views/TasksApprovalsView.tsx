import { useState } from 'react';
import { Check, CheckSquare, Plus } from 'lucide-react';
import { useCrm } from '../context/CrmContext';
import type { TaskStatus } from '../types/crm';

interface TasksApprovalsViewProps {
  mode: 'daily-tasks' | 'approvals';
  onOpenNewTask: () => void;
}

export function TasksApprovalsView({ mode, onOpenNewTask }: TasksApprovalsViewProps) {
  const { tasks, sequences, clients, updateTaskStatus, updateSequenceStatus, openDrawer } = useCrm();
  const [filter, setFilter] = useState<'all' | 'open' | 'done'>('open');

  const clientName = (clientId: string) =>
    clients.find((c) => c.id === clientId)?.name || 'Agency Operations';

  const baseTasks = mode === 'approvals' ? tasks.filter((t) => t.requiresApproval) : tasks;

  const filteredTasks = baseTasks.filter((t) => {
    if (filter === 'open') return t.status !== 'Completed' && t.status !== 'Approved';
    if (filter === 'done') return t.status === 'Completed' || t.status === 'Approved';
    return true;
  });

  const pendingSequences = sequences.filter((s) => s.status === 'Pending Approval');

  return (
    <div className="space-y-6">
      <div className="border-b border-white/[0.08] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[2.05rem] font-bold tracking-[-0.03em] leading-[1.1] text-[#F1F4F9]">
            {mode === 'approvals' ? 'Campaign & Lead Approvals' : 'Daily Tasks'}
          </h1>
          <p className="text-[13.5px] text-[#7E8B9B] mt-1.5">
            {mode === 'approvals'
              ? 'Sign off on outbound sequences and verified lead batches before dispatch'
              : 'Operational execution queue across all agency client accounts'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#14181D] border border-white/[0.08] rounded-[6px]">
            {(['open', 'done', 'all'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1 text-xs font-medium rounded-[4px] capitalize cursor-pointer transition-colors ${
                  filter === tab
                    ? 'bg-[#1B2128] text-[#F1F4F9] border border-white/[0.08]'
                    : 'text-[#7E8B9B] hover:text-[#F1F4F9] border border-transparent'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenNewTask}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer whitespace-nowrap transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Task</span>
          </button>
        </div>
      </div>

      {mode === 'approvals' && pendingSequences.length > 0 && (
        <section className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
          <div className="px-6 py-3.5 border-b border-white/[0.08] bg-[#1B2128]">
            <h2 className="font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
              Sequences Awaiting Approval
            </h2>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {pendingSequences.map((seq) => (
              <div
                key={seq.id}
                className="px-6 py-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div>
                  <p className="text-sm font-semibold text-[#F1F4F9]">{seq.name}</p>
                  <p className="text-xs text-[#7E8B9B] mt-0.5">
                    {clientName(seq.clientId)} · Trigger: {seq.triggerType} · {seq.steps.length}{' '}
                    steps
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void updateSequenceStatus(seq.id, 'Paused')}
                    className="px-3 py-1.5 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] cursor-pointer transition-colors"
                  >
                    Hold
                  </button>
                  <button
                    type="button"
                    onClick={() => void updateSequenceStatus(seq.id, 'Active')}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer transition-colors"
                  >
                    Approve & Activate
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="bg-[#14181D] border border-white/[0.08] rounded-[8px] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#1B2128] font-mono-num text-[10.5px] uppercase tracking-[0.12em] text-[#7E8B9B]">
                <th className="py-3.5 pl-5 pr-3 font-medium">Task</th>
                <th className="py-3.5 px-3 font-medium">Client</th>
                <th className="py-3.5 px-3 font-medium">Category</th>
                <th className="py-3.5 px-3 font-medium">Priority</th>
                <th className="py-3.5 px-3 font-medium">Status</th>
                <th className="py-3.5 pl-3 pr-5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-sm">
              {filteredTasks.map((task) => (
                <tr key={task.id} className="hover:bg-[#1B2128]/60 transition-colors">
                  <td className="py-3.5 pl-5 pr-3">
                    <button
                      type="button"
                      onClick={() => openDrawer({ kind: 'task', id: task.id })}
                      className="text-left cursor-pointer"
                    >
                      <p className="font-medium text-[#F1F4F9] hover:text-[#FF5A36] transition-colors">
                        {task.title}
                      </p>
                      <p className="text-xs text-[#7E8B9B] break-words max-w-sm mt-0.5">
                        {task.description}
                      </p>
                    </button>
                  </td>
                  <td className="py-3.5 px-3 text-xs text-[#7E8B9B] whitespace-nowrap">
                    {clientName(task.clientId)}
                  </td>
                  <td className="py-3.5 px-3 text-xs text-[#7E8B9B] whitespace-nowrap">{task.category}</td>
                  <td className="py-3.5 px-3 text-xs font-medium text-[#F1F4F9] whitespace-nowrap">
                    {task.priority}
                  </td>
                  <td className="py-3.5 px-3">
                    <select
                      value={task.status}
                      onChange={(e) => void updateTaskStatus(task.id, e.target.value as TaskStatus)}
                      className="text-xs border border-white/[0.10] rounded-[6px] px-2 py-1 bg-[#1B2128] text-[#F1F4F9] focus:outline-none focus:border-[#FF5A36]"
                    >
                      <option value="Pending">Pending</option>
                      <option value="In Review">In Review</option>
                      <option value="Approved">Approved</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </td>
                  <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                    {task.requiresApproval && task.status !== 'Approved' ? (
                      <button
                        type="button"
                        onClick={() => void updateTaskStatus(task.id, 'Approved')}
                        className="px-3 py-1 text-xs font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] cursor-pointer transition-colors"
                      >
                        Approve
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          void updateTaskStatus(
                            task.id,
                            task.status === 'Completed' ? 'Pending' : 'Completed',
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#F1F4F9] bg-[#1B2128] border border-white/[0.08] rounded-[6px] hover:bg-[#232A33] cursor-pointer transition-colors"
                      >
                        <Check className="w-3 h-3" />
                        <span>{task.status === 'Completed' ? 'Reopen' : 'Complete'}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filteredTasks.length === 0 && (
          <div className="py-16 px-6 flex flex-col items-center justify-center gap-3">
            <div className="w-[42px] h-[42px] border border-dashed border-white/[0.16] rounded-full flex items-center justify-center text-[#7E8B9B]">
              <CheckSquare className="w-5 h-5" />
            </div>
            <p className="font-mono-num text-xs uppercase tracking-[0.06em] text-[#7E8B9B]">
              No matching items in this queue
            </p>
          </div>
        )}

        <div className="px-6 py-3 border-t border-white/[0.08] bg-[#1B2128] font-mono-num text-[10.5px] uppercase tracking-[0.06em] text-[#7E8B9B] flex justify-between">
          <span>
            Showing {filteredTasks.length} of {baseTasks.length} queue items
          </span>
          <span>Agency Execution Queue</span>
        </div>
      </section>
    </div>
  );
}
