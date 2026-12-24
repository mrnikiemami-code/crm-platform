import { type MessageDescriptor } from '@lingui/core';
import { msg, t } from '@lingui/core/macro';
import { isDefined, isNonEmptyArray, parseRecordAccessPolicy } from 'twenty-shared/utils';

import { PermissionsExceptionCode } from 'src/engine/metadata-modules/permissions/permissions.exception';
import { getRecordAccessPolicyRuleSets } from 'src/engine/twenty-orm/record-access/utils/get-record-access-policy-rule-sets.util';

export type RecordAccessObjectPermissionEntry = {
  roleUniversalIdentifier: string;
  objectMetadataUniversalIdentifier: string;
  recordAccessPolicy?: unknown;
  inheritsObjectPermissionsFrom?: string[] | null;
};

export type RecordAccessMetadataDropError = {
  code: string;
  message: string;
  userFriendlyMessage: MessageDescriptor;
};

// Object and field validation cannot reach the object permission maps, so the
// object permission builder republishes the entries here on every run. This is
// not a second access engine: it only answers "would this drop open a policy".
const publishedEntries: RecordAccessObjectPermissionEntry[] = [];

export const publishObjectPermissionRecordAccessEntries = (
  entries: RecordAccessObjectPermissionEntry[],
) => {
  publishedEntries.length = 0;
  publishedEntries.push(...entries);
};

// A record access policy that is present but no longer parses is the damaged
// state, not an absent one: it still blocks dropping whatever it walks through
const getRelativePathFields = (policy: unknown): string[] | null => {
  if (!isDefined(policy)) {
    return [];
  }

  const parsed = parseRecordAccessPolicy(policy);

  if (!isDefined(parsed)) {
    return null;
  }

  return getRecordAccessPolicyRuleSets(parsed).flatMap((ruleSet) =>
    ruleSet.rules.flatMap((rule) =>
      rule.kind === 'inherit'
        ? rule.path.map((step) => step.fieldUniversalIdentifier)
        : [],
    ),
  );
};

export const getActiveRecordAccessDroppedByMetadata = ({
  objectUniversalIdentifiers,
  fieldUniversalIdentifiers,
}: {
  objectUniversalIdentifiers: string[];
  fieldUniversalIdentifiers: string[];
}): RecordAccessMetadataDropError[] => {
  const droppedObjects = new Set(objectUniversalIdentifiers);
  const droppedFields = new Set(fieldUniversalIdentifiers);

  if (droppedObjects.size === 0 && droppedFields.size === 0) {
    return [];
  }

  const droppedOwnPermission = publishedEntries.find(
    (entry) =>
      droppedObjects.has(entry.objectMetadataUniversalIdentifier) &&
      (isDefined(entry.recordAccessPolicy) ||
        isNonEmptyArray(entry.inheritsObjectPermissionsFrom)),
  );

  if (isDefined(droppedOwnPermission)) {
    return [
      {
        code: PermissionsExceptionCode.RECORD_ACCESS_ACTIVE_POLICY_CANNOT_BE_DROPPED,
        message: t`The object being removed carries an active record access policy`,
        userFriendlyMessage: msg`This role restricts records of this object. Clear that policy explicitly before removing the object.`,
      },
    ];
  }

  const inheritingPermission = publishedEntries.find((entry) => {
    if (
      droppedObjects.has(entry.objectMetadataUniversalIdentifier) ||
      !isDefined(entry.recordAccessPolicy)
    ) {
      return false;
    }

    const relativePathFields = getRelativePathFields(entry.recordAccessPolicy);

    // damaged policy: keep the restriction, any drop that could touch it blocks
    if (relativePathFields === null) {
      return true;
    }

    return relativePathFields.some((fieldUniversalIdentifier) =>
      droppedFields.has(fieldUniversalIdentifier),
    );
  });

  return isDefined(inheritingPermission)
    ? [
        {
          code: PermissionsExceptionCode.RECORD_ACCESS_ACTIVE_POLICY_CANNOT_BE_DROPPED,
          message: t`A record access policy walks through the metadata being removed`,
          userFriendlyMessage: msg`A role restricts records through this metadata. Clear that policy explicitly before removing it.`,
        },
      ]
    : [];
};
