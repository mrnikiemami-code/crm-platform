import { Injectable, Logger } from '@nestjs/common';
import { TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER } from 'twenty-shared/application';
import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { isDefined } from 'twenty-shared/utils';

import {
  buildRecordOwnershipFlatFieldMetadatas,
  isRecordOwnershipObject,
} from 'src/engine/metadata-modules/object-metadata/utils/build-record-ownership-flat-field-metadatas.util';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { type UniversalFlatFieldMetadata } from 'src/engine/workspace-manager/workspace-migration/universal-flat-entity/types/universal-flat-field-metadata.type';
import { type UniversalFlatIndexMetadata } from 'src/engine/workspace-manager/workspace-migration/universal-flat-entity/types/universal-flat-index-metadata.type';
import { WorkspaceMigrationValidateBuildAndRunService } from 'src/engine/workspace-manager/workspace-migration/services/workspace-migration-validate-build-and-run-service';

@Injectable()
export class RecordOwnershipMetadataProvisioningService {
  private readonly logger = new Logger(
    RecordOwnershipMetadataProvisioningService.name,
  );

  constructor(
    private readonly workspaceCacheService: WorkspaceCacheService,
    private readonly workspaceMigrationValidateBuildAndRunService: WorkspaceMigrationValidateBuildAndRunService,
  ) {}

  async provisionExistingObjects({
    workspaceId,
    workspaceCustomApplicationUniversalIdentifier,
    standardObjectsOnly = false,
    dryRun = false,
  }: {
    workspaceId: string;
    workspaceCustomApplicationUniversalIdentifier: string;
    standardObjectsOnly?: boolean;
    dryRun?: boolean;
  }): Promise<void> {
    const { flatObjectMetadataMaps, flatFieldMetadataMaps } =
      await this.workspaceCacheService.getOrRecompute(workspaceId, [
        'flatObjectMetadataMaps',
        'flatFieldMetadataMaps',
      ]);

    const workspaceMemberObject =
      flatObjectMetadataMaps.byUniversalIdentifier[
        STANDARD_OBJECTS.workspaceMember.universalIdentifier
      ];

    if (!isDefined(workspaceMemberObject)) {
      throw new Error(
        `Cannot provision record ownership without workspace member metadata in workspace ${workspaceId}`,
      );
    }

    const findFields = (identifiers: string[]) =>
      identifiers
        .map(
          (identifier) =>
            flatFieldMetadataMaps.byUniversalIdentifier[identifier],
        )
        .filter(isDefined);
    const workspaceMemberFields: UniversalFlatFieldMetadata[] = findFields(
      workspaceMemberObject.fieldUniversalIdentifiers,
    );
    const operationsByApplication = new Map<
      string,
      {
        flatFieldMetadatas: UniversalFlatFieldMetadata[];
        indexMetadatas: UniversalFlatIndexMetadata[];
      }
    >();

    for (const sourceObject of Object.values(
      flatObjectMetadataMaps.byUniversalIdentifier,
    ).filter(isDefined)) {
      const isStandardObject =
        sourceObject.applicationUniversalIdentifier ===
        TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER;

      if (
        (standardObjectsOnly && !isStandardObject) ||
        !isRecordOwnershipObject(sourceObject)
      ) {
        continue;
      }

      // twenty-standard infers deletions from its static catalog and cannot own workspace-specific ownership fields.
      const applicationUniversalIdentifier = isStandardObject
        ? workspaceCustomApplicationUniversalIdentifier
        : sourceObject.applicationUniversalIdentifier;
      const { flatFieldMetadatas, indexMetadatas, conflictingNames } =
        buildRecordOwnershipFlatFieldMetadatas({
          sourceObject,
          workspaceMemberObject,
          sourceFields: findFields(sourceObject.fieldUniversalIdentifiers),
          workspaceMemberFields,
          applicationUniversalIdentifier,
        });

      if (conflictingNames.length > 0) {
        this.logger.warn(
          `Skipped record ownership provisioning on ${sourceObject.nameSingular} in workspace ${workspaceId}; names already in use: ${conflictingNames.join(', ')}`,
        );

        continue;
      }

      if (flatFieldMetadatas.length === 0) {
        continue;
      }

      const operations = operationsByApplication.get(
        applicationUniversalIdentifier,
      ) ?? { flatFieldMetadatas: [], indexMetadatas: [] };

      operations.flatFieldMetadatas.push(...flatFieldMetadatas);
      operations.indexMetadatas.push(...indexMetadatas);
      operationsByApplication.set(applicationUniversalIdentifier, operations);
      workspaceMemberFields.push(
        ...flatFieldMetadatas.filter(
          (field) =>
            field.objectMetadataUniversalIdentifier ===
            workspaceMemberObject.universalIdentifier,
        ),
      );
    }

    for (const [
      applicationUniversalIdentifier,
      { flatFieldMetadatas, indexMetadatas },
    ] of operationsByApplication) {
      this.logger.log(
        `${dryRun ? '[DRY RUN] ' : ''}Provisioning ${flatFieldMetadatas.length} record ownership fields in workspace ${workspaceId} for application ${applicationUniversalIdentifier}`,
      );

      // This matrix already contains the engine-owned fields and indexes; treating them as caller-supplied would add raw fields to existing layouts.
      const result =
        await this.workspaceMigrationValidateBuildAndRunService.validateBuildAndRunLegacyWorkspaceMigration(
          {
            workspaceId,
            applicationUniversalIdentifier,
            isSystemBuild: true,
            dryRun,
            allFlatEntityOperationByMetadataName: {
              fieldMetadata: {
                flatEntityToCreate: flatFieldMetadatas,
                flatEntityToUpdate: [],
                flatEntityToDelete: [],
              },
              index: {
                flatEntityToCreate: indexMetadatas,
                flatEntityToUpdate: [],
                flatEntityToDelete: [],
              },
            },
          },
        );

      if (result.status === 'fail') {
        throw new Error(
          `Could not provision record ownership in workspace ${workspaceId}: ${JSON.stringify(result.report)}`,
        );
      }
    }
  }
}
