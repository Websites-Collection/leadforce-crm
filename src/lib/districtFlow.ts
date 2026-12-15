import type { SequenceStep } from '../types/crm';

export function evidenceIssue(
  url: string,
  published: string,
  discovered: string,
  today: string,
) {
  try {
    const u = new URL(url);
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      !u.hostname.includes('.') ||
      (u.pathname === '/' && !u.search)
    )
      return 'Use a direct HTTPS publication link.';
  } catch {
    return 'Enter the original publication URL.';
  }
  for (const day of [published, discovered]) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day
    )
      return 'Both dates are required for review.';
  }
  return published > discovered || discovered > today
    ? 'Check publication and discovery dates.'
    : '';
}

export function disposition(
  event: string,
  verified: boolean,
  duplicate: boolean,
) {
  switch (event) {
    case 'Opt-out':
    case 'Complaint':
      return 'Suppress across campaigns';
    case 'Bounce':
      return 'Stop and recheck mailbox';
    case 'Reply':
      return 'Stop and assign manual follow-up';
    case 'Booking':
      return 'Stop and record appointment';
    case 'Uncertain delivery':
      return 'Reconcile with provider before retry';
    case 'No response after day 5':
      return 'Close sequence';
    case 'New':
      break;
    default:
      return 'Hold for review';
  }
  return duplicate
    ? 'Resolve duplicate contact'
    : verified
      ? 'Review'
      : 'Verify work email first';
}

export function reviewSteps(): SequenceStep[] {
  return [
    'Review official source, territory and recipient eligibility',
    'Day 1 · Review introduction and source link',
    'Day 2 · Check reply and delivery',
    'Day 3 · Review educational follow-up',
    'Day 4 · Check booking and suppression',
    'Day 5 · Review final invitation and close',
  ].map((title, i) => ({
    id: 'step_' + (i + 1),
    kind: i === 0 ? 'Trigger' : 'Task',
    title,
    detail:
      i === 0
        ? 'Manual enrollment only'
        : 'Stop for reply, booking, bounce, complaint or opt-out. Confirm provider acceptance before advancing.',
    delayDays: i > 1 ? 1 : 0,
  }));
}
