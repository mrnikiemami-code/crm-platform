import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { FieldMetadataType } from 'twenty-shared/types';
import { isDefined, isPlainObject } from 'twenty-shared/utils';
import { DataSource, type EntityManager, IsNull } from 'typeorm';

import {
  KeyValuePairEntity,
  KeyValuePairType,
} from 'src/engine/core-modules/key-value-pair/key-value-pair.entity';
import { RelationType } from 'src/engine/metadata-modules/field-metadata/interfaces/relation-type.interface';
import { WorkspaceManyOrAllFlatEntityMapsCacheService } from 'src/engine/metadata-modules/flat-entity/services/workspace-many-or-all-flat-entity-maps-cache.service';
import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { type FlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/flat-field-metadata.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import {
  PermissionsException,
  PermissionsExceptionCode,
} from 'src/engine/metadata-modules/permissions/permissions.exception';
import {
  ENTITY_PERMISSION_SCOPE_AUDIT_LIMIT,
  ENTITY_PERMISSION_SCOPE_DECLARATION_KEY,
} from 'src/engine/twenty-orm/entity-permission-scope/constants/entity-permission-scope-declaration-key.constant';
import {
  type EntityPermissionScopeDeclaration,
  type EntityPermissionScopeDeclarationCacheValue,
} from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-declaration.type';
import { type EntityPermissionScopeIndex } from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-index.type';
import {
  getEntityPermissionScopeIndex,
  isOrdinaryCustomObject,
} from 'src/engine/twenty-orm/entity-permission-scope/utils/get-entity-permission-scope-index.util';
import { parseEntityPermissionScopeDeclaration } from 'src/engine/twenty-orm/entity-permission-scope/utils/parse-entity-permission-scope-declaration.util';
import { computeObjectTargetTable } from 'src/engine/utils/compute-object-target-table.util';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';

type MetadataMaps = {
  flatObjectMetadataMaps: FlatEntityMaps<FlatObjectMetadata>;
  flatFieldMetadataMaps: FlatEntityMaps<FlatFieldMetadata>;
};

type DeclarationChange = {
  workspaceId: string;
  actorUserWorkspaceId: string;
  action: string;
  subjectUniversalIdentifier: string;
  apply: (
    declaration: EntityPermissionScopeDeclaration,
    maps: MetadataMaps,
    manager: EntityManager,
  ) => Promise<void> | void;
  assertResult?: (
    index: EntityPermissionScopeIndex,
    maps: MetadataMaps,
  ) => void;
};

const EMPTY_DECLARATION = (): EntityPermissionScopeDeclaration => ({
  version: 1,
  registries: [],
  anchors: [],
  bindings: [],
  audit: [],
});

const refuse = (message: string): never => {
  throw new PermissionsException(
    `Permission scope declaration refused: ${message}`,
    PermissionsExceptionCode.INVALID_SETTING,
  );
};

const findObjectById = (
  maps: MetadataMaps,
  objectMetadataId: string,
): FlatObjectMetadata | undefined => {
  const universalIdentifier =
    maps.flatObjectMetadataMaps.universalIdentifierById[objectMetadataId];

  return isDefined(universalIdentifier)
    ? maps.flatObjectMetadataMaps.byUniversalIdentifier[universalIdentifier]
    : undefined;
};

const findFieldById = (
  maps: MetadataMaps,
  fieldMetadataId: string,
): FlatFieldMetadata | undefined => {
  const universalIdentifier =
    maps.flatFieldMetadataMaps.universalIdentifierById[fieldMetadataId];

  return isDefined(universalIdentifier)
    ? maps.flatFieldMetadataMaps.byUniversalIdentifier[universalIdentifier]
    : undefined;
};

const readJoinColumnName = (
  flatFieldMetadata: FlatFieldMetadata,
): string | undefined => {
  const settings: unknown = flatFieldMetadata.settings;

  return isPlainObject(settings) &&
    settings.relationType === RelationType.MANY_TO_ONE &&
    typeof settings.joinColumnName === 'string'
    ? settings.joinColumnName
    : undefined;
};

@Injectable()
export class EntityPermissionScopeDeclarationService {
  constructor(
    @InjectDataSource()
    private readonly coreDataSource: DataSource,
    private readonly workspaceManyOrAllFlatEntityMapsCacheService: WorkspaceManyOrAllFlatEntityMapsCacheService,
    private readonly workspaceCacheService: WorkspaceCacheService,
  ) {}

  async getDeclaration(
    workspaceId: string,
  ): Promise<EntityPermissionScopeDeclarationCacheValue> {
    const { entityPermissionScopeDeclaration } =
      await this.workspaceCacheService.getOrRecompute(workspaceId, [
        'entityPermissionScopeDeclaration',
      ]);

    return entityPermissionScopeDeclaration;
  }

  async registerRegistry({
    workspaceId,
    actorUserWorkspaceId,
    registryObjectMetadataId,
    anchorFieldMetadataId,
  }: {
    workspaceId: string;
    actorUserWorkspaceId: string;
    registryObjectMetadataId: string;
    anchorFieldMetadataId: string;
  }) {
    const maps = await this.getMetadataMaps(workspaceId);
    const registryObject =
      findObjectById(maps, registryObjectMetadataId) ??
      refuse('registry object not found');
    const anchorField =
      findFieldById(maps, anchorFieldMetadataId) ??
      refuse('anchor field not found');

    return this.changeDeclaration({
      workspaceId,
      actorUserWorkspaceId,
      action: 'registerRegistry',
      subjectUniversalIdentifier: registryObject.universalIdentifier,
      apply: async (declaration, currentMaps, manager) => {
        const existing = declaration.registries.find(
          (registry) =>
            registry.registryObjectUniversalIdentifier ===
            registryObject.universalIdentifier,
        );

        if (
          isDefined(existing) &&
          existing.anchorFieldUniversalIdentifier !==
            anchorField.universalIdentifier
        ) {
          refuse('the registry is already declared with another anchor field');
        }

        await this.assertNoLinkedRows({
          workspaceId,
          maps: currentMaps,
          targetObject: registryObject,
          manager,
          // custom objects pointing at a registry are bindings to be or are
          // guarded as references
          isExcludedField: (field) =>
            isOrdinaryCustomObject(
              findObjectById(currentMaps, field.objectMetadataId),
            ),
        });

        if (isDefined(existing)) {
          existing.state = 'active';

          return;
        }

        declaration.registries.push({
          registryObjectUniversalIdentifier: registryObject.universalIdentifier,
          anchorFieldUniversalIdentifier: anchorField.universalIdentifier,
          state: 'active',
        });
      },
      assertResult: (index) => {
        const registry = index.registryByObjectMetadataId.get(
          registryObject.id,
        );

        if (registry?.kind !== 'registry') {
          refuse(
            registry?.kind === 'invalid'
              ? registry.reason
              : 'registry was not admitted',
          );
        }
      },
    });
  }

  async designateAnchor({
    workspaceId,
    actorUserWorkspaceId,
    anchorObjectMetadataId,
    registryObjectMetadataId,
  }: {
    workspaceId: string;
    actorUserWorkspaceId: string;
    anchorObjectMetadataId: string;
    registryObjectMetadataId: string;
  }) {
    const maps = await this.getMetadataMaps(workspaceId);
    const anchorObject =
      findObjectById(maps, anchorObjectMetadataId) ??
      refuse('anchor object not found');
    const registryObject =
      findObjectById(maps, registryObjectMetadataId) ??
      refuse('registry object not found');

    return this.changeDeclaration({
      workspaceId,
      actorUserWorkspaceId,
      action: 'designateAnchor',
      subjectUniversalIdentifier: anchorObject.universalIdentifier,
      apply: (declaration) => {
        const existing = declaration.anchors.find(
          (anchor) =>
            anchor.anchorObjectUniversalIdentifier ===
            anchorObject.universalIdentifier,
        );

        if (
          isDefined(existing) &&
          existing.registryObjectUniversalIdentifier !==
            registryObject.universalIdentifier
        ) {
          refuse('the anchor is already designated for another registry');
        }

        if (isDefined(existing)) {
          existing.state = 'active';

          return;
        }

        declaration.anchors.push({
          anchorObjectUniversalIdentifier: anchorObject.universalIdentifier,
          registryObjectUniversalIdentifier: registryObject.universalIdentifier,
          state: 'active',
        });
      },
      assertResult: (index) => {
        if (
          index.registryObjectMetadataIdByAnchorObjectMetadataId.get(
            anchorObject.id,
          ) !== registryObject.id
        ) {
          refuse(
            'the anchor must be an active custom object outside any scope, designated for one valid registry',
          );
        }
      },
    });
  }

  async registerBinding({
    workspaceId,
    actorUserWorkspaceId,
    scopeFieldMetadataId,
  }: {
    workspaceId: string;
    actorUserWorkspaceId: string;
    scopeFieldMetadataId: string;
  }) {
    const maps = await this.getMetadataMaps(workspaceId);
    const scopeField =
      findFieldById(maps, scopeFieldMetadataId) ??
      refuse('scope field not found');
    const businessObject =
      findObjectById(maps, scopeField.objectMetadataId) ??
      refuse('business object not found');
    const registryObject =
      (isDefined(scopeField.relationTargetObjectMetadataId)
        ? findObjectById(maps, scopeField.relationTargetObjectMetadataId)
        : undefined) ?? refuse('the scope field does not target a registry');

    return this.changeDeclaration({
      workspaceId,
      actorUserWorkspaceId,
      action: 'registerBinding',
      subjectUniversalIdentifier: businessObject.universalIdentifier,
      apply: async (declaration, currentMaps, manager) => {
        const existing = declaration.bindings.find(
          (binding) =>
            binding.businessObjectUniversalIdentifier ===
            businessObject.universalIdentifier,
        );

        if (
          isDefined(existing) &&
          existing.scopeFieldUniversalIdentifier !==
            scopeField.universalIdentifier
        ) {
          refuse('the business object is already bound through another field');
        }

        await this.assertNoLinkedRows({
          workspaceId,
          maps: currentMaps,
          targetObject: businessObject,
          manager,
          isExcludedField: () => false,
        });

        if (isDefined(existing)) {
          existing.state = 'active';

          return;
        }

        declaration.bindings.push({
          businessObjectUniversalIdentifier: businessObject.universalIdentifier,
          scopeFieldUniversalIdentifier: scopeField.universalIdentifier,
          registryObjectUniversalIdentifier: registryObject.universalIdentifier,
          state: 'active',
        });
      },
      assertResult: (index) => {
        const boundObject = index.boundObjectByObjectMetadataId.get(
          businessObject.id,
        );

        if (boundObject?.kind !== 'bound') {
          refuse(
            boundObject?.kind === 'invalid'
              ? boundObject.reason
              : 'binding was not admitted',
          );
        }
      },
    });
  }

  // Retiring denies first: a retired registry or binding refuses every read
  // and write, and a retired anchor stops admitting anyone
  async retireSubject({
    workspaceId,
    actorUserWorkspaceId,
    objectMetadataId,
  }: {
    workspaceId: string;
    actorUserWorkspaceId: string;
    objectMetadataId: string;
  }) {
    const maps = await this.getMetadataMaps(workspaceId);
    const subject =
      findObjectById(maps, objectMetadataId) ?? refuse('object not found');

    return this.changeDeclaration({
      workspaceId,
      actorUserWorkspaceId,
      action: 'retireSubject',
      subjectUniversalIdentifier: subject.universalIdentifier,
      apply: (declaration) => {
        const entries = this.findEntries(
          declaration,
          subject.universalIdentifier,
        );

        if (entries.length === 0) {
          refuse('the object is not declared');
        }

        for (const entry of entries) {
          entry.state = 'retired';
        }
      },
    });
  }

  // Removing a declaration entry reopens nothing that still holds data: the
  // entry must be retired and its object gone or empty, soft-deleted rows
  // included
  async forgetSubject({
    workspaceId,
    actorUserWorkspaceId,
    subjectUniversalIdentifier,
  }: {
    workspaceId: string;
    actorUserWorkspaceId: string;
    subjectUniversalIdentifier: string;
  }) {
    return this.changeDeclaration({
      workspaceId,
      actorUserWorkspaceId,
      action: 'forgetSubject',
      subjectUniversalIdentifier,
      apply: async (declaration, maps, manager) => {
        const entries = this.findEntries(
          declaration,
          subjectUniversalIdentifier,
        );

        if (entries.length === 0) {
          refuse('the object is not declared');
        }

        if (entries.some((entry) => entry.state !== 'retired')) {
          refuse('retire the object before removing its declaration');
        }

        const subject =
          maps.flatObjectMetadataMaps.byUniversalIdentifier[
            subjectUniversalIdentifier
          ];

        if (isDefined(subject)) {
          const [{ count }] = await manager.query(
            `SELECT count(*)::int AS count FROM ${escapeIdentifier(getWorkspaceSchemaName(workspaceId))}.${escapeIdentifier(computeObjectTargetTable(subject))}`,
          );

          if (count > 0) {
            refuse(
              `the object still holds ${count} records, soft-deleted ones included`,
            );
          }
        }

        await this.assertAnchorIsNotNamed({
          workspaceId,
          declaration,
          maps,
          manager,
          anchorUniversalIdentifier: subjectUniversalIdentifier,
        });

        declaration.registries = declaration.registries.filter(
          (registry) =>
            registry.registryObjectUniversalIdentifier !==
            subjectUniversalIdentifier,
        );
        declaration.anchors = declaration.anchors.filter(
          (anchor) =>
            anchor.anchorObjectUniversalIdentifier !==
            subjectUniversalIdentifier,
        );
        declaration.bindings = declaration.bindings.filter(
          (binding) =>
            binding.businessObjectUniversalIdentifier !==
            subjectUniversalIdentifier,
        );
      },
    });
  }

  private findEntries(
    declaration: EntityPermissionScopeDeclaration,
    subjectUniversalIdentifier: string,
  ) {
    return [
      ...declaration.registries.filter(
        (registry) =>
          registry.registryObjectUniversalIdentifier ===
          subjectUniversalIdentifier,
      ),
      ...declaration.anchors.filter(
        (anchor) =>
          anchor.anchorObjectUniversalIdentifier === subjectUniversalIdentifier,
      ),
      ...declaration.bindings.filter(
        (binding) =>
          binding.businessObjectUniversalIdentifier ===
          subjectUniversalIdentifier,
      ),
    ];
  }

  // A registry row naming the anchor, even soft-deleted, could be restored
  // and would then point at an anchor nobody governs any more
  private async assertAnchorIsNotNamed({
    workspaceId,
    declaration,
    maps,
    manager,
    anchorUniversalIdentifier,
  }: {
    workspaceId: string;
    declaration: EntityPermissionScopeDeclaration;
    maps: MetadataMaps;
    manager: EntityManager;
    anchorUniversalIdentifier: string;
  }) {
    for (const anchor of declaration.anchors) {
      if (
        anchor.anchorObjectUniversalIdentifier !== anchorUniversalIdentifier
      ) {
        continue;
      }

      const registryObject =
        maps.flatObjectMetadataMaps.byUniversalIdentifier[
          anchor.registryObjectUniversalIdentifier
        ];
      const registryDeclaration = declaration.registries.find(
        (registry) =>
          registry.registryObjectUniversalIdentifier ===
          anchor.registryObjectUniversalIdentifier,
      );
      const anchorField = isDefined(registryDeclaration)
        ? maps.flatFieldMetadataMaps.byUniversalIdentifier[
            registryDeclaration.anchorFieldUniversalIdentifier
          ]
        : undefined;

      if (!isDefined(registryObject) || !isDefined(anchorField)) {
        continue;
      }

      const [{ count }] = await manager.query(
        `SELECT count(*)::int AS count FROM ${escapeIdentifier(getWorkspaceSchemaName(workspaceId))}.${escapeIdentifier(computeObjectTargetTable(registryObject))} WHERE ${escapeIdentifier(anchorField.name)} = $1`,
        [anchorUniversalIdentifier],
      );

      if (count > 0) {
        refuse(`${count} registry rows still name this anchor`);
      }
    }
  }

  // Rows linked before registration would stay reachable through paths the
  // gate never sees, so registration waits until none exist
  private async assertNoLinkedRows({
    workspaceId,
    maps,
    targetObject,
    manager,
    isExcludedField,
  }: {
    workspaceId: string;
    maps: MetadataMaps;
    targetObject: FlatObjectMetadata;
    manager: EntityManager;
    isExcludedField: (field: FlatFieldMetadata) => boolean;
  }) {
    const schemaName = escapeIdentifier(getWorkspaceSchemaName(workspaceId));
    const linkedCounts: string[] = [];

    for (const field of Object.values(
      maps.flatFieldMetadataMaps.byUniversalIdentifier,
    ).filter(isDefined)) {
      const joinColumnName = readJoinColumnName(field);
      const hostObject = findObjectById(maps, field.objectMetadataId);

      if (
        field.relationTargetObjectMetadataId !== targetObject.id ||
        (field.type !== FieldMetadataType.RELATION &&
          field.type !== FieldMetadataType.MORPH_RELATION) ||
        !isDefined(joinColumnName) ||
        !isDefined(hostObject) ||
        hostObject.id === targetObject.id ||
        isExcludedField(field)
      ) {
        continue;
      }

      const [{ count }] = await manager.query(
        `SELECT count(*)::int AS count FROM ${schemaName}.${escapeIdentifier(computeObjectTargetTable(hostObject))} WHERE ${escapeIdentifier(joinColumnName)} IS NOT NULL`,
      );

      if (count > 0) {
        linkedCounts.push(`${hostObject.nameSingular}.${field.name}=${count}`);
      }
    }

    if (linkedCounts.length > 0) {
      refuse(
        `records are already linked to ${targetObject.nameSingular} (${linkedCounts.join(', ')})`,
      );
    }
  }

  private async getMetadataMaps(workspaceId: string): Promise<MetadataMaps> {
    const { flatObjectMetadataMaps, flatFieldMetadataMaps } =
      await this.workspaceManyOrAllFlatEntityMapsCacheService.getOrRecomputeManyOrAllFlatEntityMaps(
        {
          workspaceId,
          flatMapsKeys: ['flatObjectMetadataMaps', 'flatFieldMetadataMaps'],
        },
      );

    return { flatObjectMetadataMaps, flatFieldMetadataMaps };
  }

  private async changeDeclaration({
    workspaceId,
    actorUserWorkspaceId,
    action,
    subjectUniversalIdentifier,
    apply,
    assertResult,
  }: DeclarationChange): Promise<EntityPermissionScopeDeclaration> {
    const maps = await this.getMetadataMaps(workspaceId);

    const declaration = await this.coreDataSource.transaction(
      async (manager) => {
        const where = {
          key: ENTITY_PERMISSION_SCOPE_DECLARATION_KEY,
          workspaceId,
          userId: IsNull(),
          applicationId: IsNull(),
        };

        // the row lock serialises concurrent declaration changes; the unique
        // workspace key makes a concurrent first insert fail instead of fork
        const existingRow = await manager.findOne(KeyValuePairEntity, {
          where,
          lock: { mode: 'pessimistic_write' },
          withDeleted: true,
        });

        const parsed = isDefined(existingRow)
          ? parseEntityPermissionScopeDeclaration([existingRow])
          : { status: 'absent' as const };

        if (parsed.status === 'malformed') {
          refuse(`the stored declaration is malformed (${parsed.reason})`);
        }

        const nextDeclaration =
          parsed.status === 'declared'
            ? structuredClone(parsed.declaration)
            : EMPTY_DECLARATION();

        await apply(nextDeclaration, maps, manager);

        if (isDefined(assertResult)) {
          assertResult(
            getEntityPermissionScopeIndex({
              flatObjectMetadataMaps: maps.flatObjectMetadataMaps,
              flatFieldMetadataMaps: maps.flatFieldMetadataMaps,
              declaration: { status: 'declared', declaration: nextDeclaration },
            }),
            maps,
          );
        }

        nextDeclaration.audit = [
          ...nextDeclaration.audit,
          {
            at: new Date().toISOString(),
            action,
            actorUserWorkspaceId,
            subjectUniversalIdentifier,
          },
        ].slice(-ENTITY_PERMISSION_SCOPE_AUDIT_LIMIT);

        const value = nextDeclaration as unknown as KeyValuePairEntity['value'];

        if (isDefined(existingRow)) {
          await manager.update(KeyValuePairEntity, existingRow.id, { value });
        } else {
          await manager.insert(KeyValuePairEntity, {
            key: ENTITY_PERMISSION_SCOPE_DECLARATION_KEY,
            workspaceId,
            userId: null,
            applicationId: null,
            type: KeyValuePairType.CONFIG_VARIABLE,
            value,
          });
        }

        return nextDeclaration;
      },
    );

    await this.workspaceCacheService.invalidateAndRecompute(workspaceId, [
      'entityPermissionScopeDeclaration',
    ]);

    return declaration;
  }
}
