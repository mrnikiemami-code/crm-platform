export type LeadSnapshot = {
  id: string | null;
  personId: string | null;
  name: string | null;
  performedByName: string | null;
  personName: string | null;
};

export type RegistrationTargetProblem =
  | 'SOURCE_NOT_FOUND'
  | 'NO_LEAD_FOR_INTERACTION'
  | 'NO_PERSON_ON_LEAD';

type ResolvedRegistrationSource = {
  kind: 'RESOLVED';
  leadId: string;
  personId: string;
  leadName: string | null;
  personName: string | null;
  performedByName: string | null;
};

type UnresolvedRegistrationSource = {
  kind: 'UNRESOLVED';
  reason: RegistrationTargetProblem;
};

export type RegistrationTarget =
  | (ResolvedRegistrationSource & { eventId: string; eventName: string | null })
  | UnresolvedRegistrationSource;

// A sales lead is reusable. Registration selects its own event, not an event
// inherited from the lead.
export const resolveRegistrationSource = (
  lead: LeadSnapshot | null,
): ResolvedRegistrationSource | UnresolvedRegistrationSource => {
  if (lead === null || !lead.id) {
    return { kind: 'UNRESOLVED', reason: 'SOURCE_NOT_FOUND' };
  }

  if (!lead.personId) {
    return { kind: 'UNRESOLVED', reason: 'NO_PERSON_ON_LEAD' };
  }

  return {
    kind: 'RESOLVED',
    leadId: lead.id,
    personId: lead.personId,
    leadName: lead.name,
    personName: lead.personName,
    performedByName: lead.performedByName,
  };
};
