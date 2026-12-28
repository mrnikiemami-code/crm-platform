import { ActiveEventConfigurationError, type ActiveEvent } from 'src/data/active-events';
import { type RegistrationTargetProblem, resolveRegistrationSource } from 'src/domain/registration-target';
import { lookupLead } from 'src/services/lead-lookup';

export type PrepareRegistrationRequest = {
  sourceObjectNameSingular: string;
  sourceRecordId: string;
};

export type PreparedRegistration = {
  success: true;
  leadId: string;
  leadName: string | null;
  personId: string;
  personName: string | null;
  performedByName: string | null;
  activeEvents: ActiveEvent[];
};

export type PrepareRegistrationFailure = {
  success: false;
  reason: RegistrationTargetProblem | 'UNREADABLE' | 'ACTIVE_EVENT_CONFIGURATION_UNAVAILABLE';
};

export type PrepareRegistrationDependencies = {
  execute: (query: string) => Promise<Record<string, unknown>>;
  loadActiveEvents: () => Promise<ActiveEvent[]>;
};

const LOOKUP_PROBLEMS: Record<string, RegistrationTargetProblem | 'UNREADABLE'> = {
  SOURCE_MISSING: 'SOURCE_NOT_FOUND',
  NO_LEAD: 'NO_LEAD_FOR_INTERACTION',
  UNREADABLE: 'UNREADABLE',
};

export const prepareRegistration = async (
  request: PrepareRegistrationRequest,
  dependencies: PrepareRegistrationDependencies,
): Promise<PreparedRegistration | PrepareRegistrationFailure> => {
  const lookup = await lookupLead(
    request.sourceObjectNameSingular,
    request.sourceRecordId,
    { execute: dependencies.execute },
  );

  if (lookup.kind !== 'FOUND') {
    return { success: false, reason: LOOKUP_PROBLEMS[lookup.kind] };
  }

  const source = resolveRegistrationSource(lookup.snapshot);

  if (source.kind === 'UNRESOLVED') {
    return { success: false, reason: source.reason };
  }

  try {
    const activeEvents = await dependencies.loadActiveEvents();

    return {
      success: true,
      leadId: source.leadId,
      leadName: source.leadName,
      personId: source.personId,
      personName: source.personName,
      performedByName: source.performedByName,
      activeEvents,
    };
  } catch (error) {
    return {
      success: false,
      reason: error instanceof ActiveEventConfigurationError
        ? 'ACTIVE_EVENT_CONFIGURATION_UNAVAILABLE'
        : 'UNREADABLE',
    };
  }
};
