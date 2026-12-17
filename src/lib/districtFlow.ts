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

const copy: Record<number,string> = {
  1: 'Would a virtual retirement review be helpful?\n\nHello,\n\nIf you have questions about your educator retirement benefits, would you like to schedule a virtual review? Reply with a convenient time and your time zone.\n\nAppointment Coordinator',
  3: 'Questions to bring to a retirement review\n\nHello,\n\nTwo questions you can bring to a review are how to check your service credit and where to find your latest benefit estimate. Would you like to arrange a time to discuss them?\n\nAppointment Coordinator',
  5: 'Closing the loop on your retirement review invitation\n\nHello,\n\nThis is my last follow-up. If you would like a virtual retirement review, reply with a time that works for you. Otherwise, no action is needed.\n\nAppointment Coordinator',
};

export function reviewSteps(): SequenceStep[] {
  return [
    'Review official source, territory and recipient eligibility',
    'Day 1 · Review invitation',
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
        ? 'Internal drafts only. Verify sender, booking link, required disclosures, mailing address and unsubscribe before any separate release.'
        : copy[i] ?? 'Stop for reply, booking, bounce, complaint or opt-out. Confirm provider acceptance before advancing.',
    delayDays: i > 1 ? 1 : 0,
  }));
}
