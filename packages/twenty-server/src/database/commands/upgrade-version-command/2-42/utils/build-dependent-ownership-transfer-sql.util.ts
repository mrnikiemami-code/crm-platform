import {
  DEPENDENT_OWNERSHIP_COLUMNS,
  DEPENDENT_OWNERSHIP_TRANSFER_SETTING,
} from 'src/engine/twenty-orm/repository/utils/resolve-dependent-ownership-transfer.util';

const quoteIdentifier = (identifier: string): string =>
  `"${identifier.replace(/"/g, '""')}"`;

export const DEPENDENT_OWNERSHIP_TRIGGER_DEFINITIONS = [
  {
    table: '_eventLead',
    trigger: 'sy_record_access_event_lead',
    label: 'eventLead',
  },
  {
    table: '_eventRegistration',
    trigger: 'sy_record_access_event_registration',
    label: 'eventRegistration',
  },
  {
    table: '_registrationPayment',
    trigger: 'sy_record_access_registration_payment',
    label: 'registrationPayment',
  },
  {
    table: '_salesInteraction',
    trigger: 'sy_record_access_sales_interaction',
    label: 'salesInteraction',
  },
] as const;

// Replace only the BEFORE-trigger functions. No row, table, constraint or
// propagation trigger is rewritten. The original resolve function continues
// to enforce equality for inserts, re-parenting and unapproved updates.
export const buildDependentOwnershipTransferSql = (
  schemaName: string,
  strict = false,
): string => {
  const schema = quoteIdentifier(schemaName);

  return DEPENDENT_OWNERSHIP_TRIGGER_DEFINITIONS.map(({ table, trigger, label }) => {
    const { parent, owner } = DEPENDENT_OWNERSHIP_COLUMNS[table];
    const parentColumn = quoteIdentifier(parent);
    const ownerColumn = quoteIdentifier(owner);
    const indirect =
      table === '_registrationPayment' || table === '_salesInteraction';
    const pathTable =
      table === '_registrationPayment' ? '_eventRegistration' : '_eventLead';
    const resolvePerson = indirect
      ? `SELECT parent_row."personId" INTO v_person_id
    FROM ${schema}.${quoteIdentifier(pathTable)} parent_row
   WHERE parent_row.id = NEW.${parentColumn};`
      : `v_person_id := NEW.${parentColumn};`;

    const approvedTransfer = strict
      ? ''
      : `
  IF TG_OP = 'UPDATE' THEN
    IF NEW.${parentColumn} IS NOT DISTINCT FROM OLD.${parentColumn} THEN
      v_scope := NULLIF(current_setting('${DEPENDENT_OWNERSHIP_TRANSFER_SETTING}', true), '')::jsonb;
      IF v_scope->>'schema' = TG_TABLE_SCHEMA
         AND v_scope->>'table' = TG_TABLE_NAME
         AND (v_scope->'recordIds') ? NEW.id::text
         AND v_scope->'memberId' = COALESCE(to_jsonb(NEW.${ownerColumn}), 'null'::jsonb)
      THEN
        RETURN NEW;
      END IF;
    END IF;
  END IF;
`;

    return `CREATE OR REPLACE FUNCTION ${schema}.${trigger}()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_person_id uuid;
  ${strict ? '' : 'v_scope jsonb;'}
BEGIN
${approvedTransfer}
  ${resolvePerson}
  NEW.${ownerColumn} := ${schema}.sy_record_access_resolve(
    NEW.${ownerColumn}, v_person_id, '${label}', NEW.${ownerColumn});
  RETURN NEW;
END; $$;`;
  }).join('\n');
};
