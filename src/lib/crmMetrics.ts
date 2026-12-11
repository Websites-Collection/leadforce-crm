import type { AppointmentRecord, ClientRecord, ContactRecord, SignalRecord } from '../types/crm';

export interface DistrictSummary {
  name: string;
  signalCount: number;
  contactCount: number;
  pipeline: number;
}

export function aggregateDistricts(
  clients: Pick<ClientRecord, 'district'>[],
  signals: Pick<SignalRecord, 'district'>[],
  contacts: Pick<ContactRecord, 'district' | 'dealValue'>[],
): DistrictSummary[] {
  const names = new Set<string>();
  clients.forEach((c) => {
    if (c.district) names.add(c.district);
  });
  signals.forEach((s) => {
    if (s.district) names.add(s.district);
  });
  contacts.forEach((c) => {
    if (c.district) names.add(c.district);
  });

  return Array.from(names).map((name) => {
    const distContacts = contacts.filter((c) => c.district === name);
    const distSignals = signals.filter((s) => s.district === name);
    const pipeline = distContacts.reduce((acc, c) => acc + c.dealValue, 0);
    return {
      name,
      signalCount: distSignals.length,
      contactCount: distContacts.length,
      pipeline,
    };
  });
}

export function computeDashboardCounts(
  signals: Pick<SignalRecord, 'status'>[],
  contacts: Pick<ContactRecord, 'stage' | 'verified'>[],
  appointments: Pick<AppointmentRecord, 'status'>[],
) {
  const activeSignalsCount = signals.filter(
    (s) => s.status === 'New' || s.status === 'Reviewed',
  ).length;
  const qualifiedLeadsCount = contacts.filter((c) => c.stage !== 'Signal Detected').length;
  const bookingsCount =
    appointments.filter((a) => a.status === 'Confirmed' || a.status === 'Completed').length +
    contacts.filter((c) => c.stage === 'Booked' && appointments.length === 0).length;

  return {
    activeSignalsCount,
    qualifiedLeadsCount,
    bookingsCount,
    verifiedLeadsCount: contacts.filter((c) => c.verified).length,
    newSignalsCount: signals.filter((s) => s.status === 'New').length,
  };
}
