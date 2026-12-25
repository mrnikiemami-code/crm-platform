import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import {
  FieldMetadataType,
  type RecordAccessPolicy,
} from 'twenty-shared/types';
import { isDefined, isNonEmptyArray } from 'twenty-shared/utils';

import { resolveImplicitInheritedRecordAccessPolicy } from 'src/engine/twenty-orm/record-access/utils/build-implicit-inherited-record-access-policy.util';
import { getRecordAccessPolicyRuleSets } from 'src/engine/twenty-orm/record-access/utils/get-record-access-policy-rule-sets.util';
import { resolveRecordAccessPolicyLifecycle } from 'src/engine/twenty-orm/record-access/utils/resolve-record-access-policy-lifecycle.util';
import {
  type RecordAccessRelationField,
  resolveRecordAccessRelationStep,
} from 'src/engine/twenty-orm/record-access/utils/resolve-record-access-relation-step.util';

type DependencyObject = {
  universalIdentifier: string;
  readability: string;
  readabilityParentFieldUniversalIdentifiers: string[] | null;
};

type DependencyField = RecordAccessRelationField & { name: string };

type DependencyPermission = {
  universalIdentifier: string;
  roleUniversalIdentifier: string;
  objectMetadataUniversalIdentifier: string;
  recordAccessPolicyState: string | null;
  recordAccessPolicy: unknown;
  isRecordAccessPolicyJsonNull: boolean;
  inheritsObjectPermissionsFrom: string[] | null;
};

export type CommittedRecordAccessMetadata = {
  objects: readonly DependencyObject[];
  fields: readonly DependencyField[];
  permissions: readonly DependencyPermission[];
};

type RecordAccessStructuralChanges = {
  objectUniversalIdentifiers: ReadonlySet<string>;
  fieldUniversalIdentifiers: ReadonlySet<string>;
  deletedObjectUniversalIdentifiers: ReadonlySet<string>;
  deletedRoleUniversalIdentifiers: ReadonlySet<string>;
  deletedPermissionUniversalIdentifiers: ReadonlySet<string>;
};

type RecordAccessDependency =
  | { kind: 'permission'; universalIdentifier: string }
  | { kind: 'implicit-readability'; universalIdentifier: string };

export const getCommittedRecordAccessDependency = ({
  committed,
  changes,
}: {
  committed: CommittedRecordAccessMetadata;
  changes: RecordAccessStructuralChanges;
}): RecordAccessDependency | undefined => {
  const objectChanged = (identifier: string) =>
    changes.objectUniversalIdentifiers.has(identifier) ||
    changes.deletedObjectUniversalIdentifiers.has(identifier);
  const hasStructuralChanges =
    changes.objectUniversalIdentifiers.size > 0 ||
    changes.deletedObjectUniversalIdentifiers.size > 0 ||
    changes.fieldUniversalIdentifiers.size > 0;
  const objectUniversalIdentifiers = new Set(
    committed.objects.map(({ universalIdentifier }) => universalIdentifier),
  );
  const fieldsByUniversalIdentifier = Object.fromEntries(
    committed.fields.map((field) => [field.universalIdentifier, field]),
  );
  const fieldsByObject = new Map<string, DependencyField[]>();

  for (const field of committed.fields) {
    if (isDefined(field.objectMetadataUniversalIdentifier)) {
      const objectFields =
        fieldsByObject.get(field.objectMetadataUniversalIdentifier) ?? [];

      objectFields.push(field);
      fieldsByObject.set(field.objectMetadataUniversalIdentifier, objectFields);
    }
  }

  const fieldChanged = (identifier: string) => {
    const owner =
      fieldsByUniversalIdentifier[identifier]
        ?.objectMetadataUniversalIdentifier;

    return (
      changes.fieldUniversalIdentifiers.has(identifier) ||
      (isDefined(owner) && changes.deletedObjectUniversalIdentifiers.has(owner))
    );
  };

  const policyUsesChangedMetadata = (
    policy: RecordAccessPolicy,
    source: string,
    removingImplicitLeaf: boolean,
  ) =>
    getRecordAccessPolicyRuleSets(policy).some(({ rules }) =>
      rules.some((rule) => {
        if (rule.kind === 'creator') {
          return (
            !removingImplicitLeaf &&
            fieldsByObject
              .get(source)
              ?.some(
                (field) =>
                  field.name === 'createdBy' &&
                  field.type === FieldMetadataType.ACTOR &&
                  fieldChanged(field.universalIdentifier),
              ) === true
          );
        }

        let currentObjects = new Set([source]);

        for (const step of rule.path) {
          const nextObjects = new Set<string>();

          for (const currentObjectUniversalIdentifier of currentObjects) {
            const resolution = resolveRecordAccessRelationStep({
              fieldUniversalIdentifier: step.fieldUniversalIdentifier,
              currentObjectUniversalIdentifier,
              fieldsByUniversalIdentifier,
              objectUniversalIdentifiers,
            });

            if (resolution.kind === 'broken') {
              return hasStructuralChanges;
            }

            for (const branch of resolution.branches) {
              if (
                objectChanged(branch.targetObjectUniversalIdentifier) ||
                (!removingImplicitLeaf &&
                  fieldChanged(branch.field.universalIdentifier)) ||
                (!removingImplicitLeaf &&
                  isDefined(branch.inverseFieldUniversalIdentifier) &&
                  fieldChanged(branch.inverseFieldUniversalIdentifier))
              ) {
                return true;
              }

              nextObjects.add(branch.targetObjectUniversalIdentifier);
            }
          }

          currentObjects = nextObjects;
        }

        if (rule.kind !== 'member') {
          return false;
        }

        const memberObject =
          STANDARD_OBJECTS.workspaceMember.universalIdentifier;

        return (
          (hasStructuralChanges &&
            (!currentObjects.has(memberObject) || currentObjects.size !== 1)) ||
          objectChanged(memberObject) ||
          fieldsByObject
            .get(memberObject)
            ?.some(
              (field) =>
                (field.name === 'id' || field.name === 'deletedAt') &&
                fieldChanged(field.universalIdentifier),
            ) === true
        );
      }),
    );

  const deletedPermissionObjectsByRole = new Map<string, Set<string>>();

  for (const permission of committed.permissions) {
    if (
      changes.deletedPermissionUniversalIdentifiers.has(
        permission.universalIdentifier,
      )
    ) {
      const deletedObjects =
        deletedPermissionObjectsByRole.get(
          permission.roleUniversalIdentifier,
        ) ?? new Set<string>();

      deletedObjects.add(permission.objectMetadataUniversalIdentifier);
      deletedPermissionObjectsByRole.set(
        permission.roleUniversalIdentifier,
        deletedObjects,
      );
    }
  }

  for (const permission of committed.permissions) {
    const lifecycle = resolveRecordAccessPolicyLifecycle({
      recordAccessPolicyState: permission.recordAccessPolicyState,
      recordAccessPolicy: permission.isRecordAccessPolicyJsonNull
        ? {}
        : permission.recordAccessPolicy,
    });
    const inheritanceSources = permission.inheritsObjectPermissionsFrom;
    const source = permission.objectMetadataUniversalIdentifier;

    if (
      (lifecycle.kind === 'policy' || isNonEmptyArray(inheritanceSources)) &&
      (objectChanged(source) ||
        changes.deletedRoleUniversalIdentifiers.has(
          permission.roleUniversalIdentifier,
        ) ||
        changes.deletedPermissionUniversalIdentifiers.has(
          permission.universalIdentifier,
        ) ||
        inheritanceSources?.some(
          (identifier) =>
            objectChanged(identifier) ||
            deletedPermissionObjectsByRole
              .get(permission.roleUniversalIdentifier)
              ?.has(identifier) === true,
        ) === true ||
        (lifecycle.kind === 'policy' &&
          (lifecycle.policy === null
            ? hasStructuralChanges
            : policyUsesChangedMetadata(lifecycle.policy, source, false))))
    ) {
      return {
        kind: 'permission',
        universalIdentifier: permission.universalIdentifier,
      };
    }
  }

  for (const object of committed.objects) {
    const implicitPolicy = resolveImplicitInheritedRecordAccessPolicy(object);
    const identifier = object.universalIdentifier;
    const removingImplicitLeaf =
      changes.deletedObjectUniversalIdentifiers.has(identifier);

    if (
      (implicitPolicy.kind === 'broken' &&
        hasStructuralChanges &&
        !removingImplicitLeaf) ||
      (implicitPolicy.kind === 'active' &&
        ((!removingImplicitLeaf && objectChanged(identifier)) ||
          policyUsesChangedMetadata(
            implicitPolicy.policy,
            identifier,
            removingImplicitLeaf,
          )))
    ) {
      return { kind: 'implicit-readability', universalIdentifier: identifier };
    }
  }

  return undefined;
};
