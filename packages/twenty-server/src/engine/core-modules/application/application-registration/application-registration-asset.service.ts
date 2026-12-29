import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { ServerFileFolder } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';
import { Repository } from 'typeorm';
import { type QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';

import { ApplicationRegistrationEntity } from 'src/engine/core-modules/application/application-registration/application-registration.entity';
import { ApplicationRegistrationService } from 'src/engine/core-modules/application/application-registration/application-registration.service';
import { isStorableAssetPath } from 'src/engine/core-modules/application/application-registration/utils/is-storable-asset-path.util';
import { FileStorageException } from 'src/engine/core-modules/file-storage/interfaces/file-storage-exception';
import { ServerFileStorageService } from 'src/engine/core-modules/file-storage/services/server-file-storage.service';
import { prepareFileForStorageOrThrow } from 'src/engine/core-modules/file-storage/utils/prepare-file-for-storage-or-throw.util';
import type { ApplicationManifest } from 'twenty-shared/application';

export type ReadRegistrationAsset = (path: string) => Promise<Buffer | null>;

// Only rehost logos. Leave historical gallery metadata intact.
@Injectable()
export class ApplicationRegistrationAssetService {
  private readonly logger = new Logger(
    ApplicationRegistrationAssetService.name,
  );

  constructor(
    @InjectRepository(ApplicationRegistrationEntity)
    private readonly applicationRegistrationRepository: Repository<ApplicationRegistrationEntity>,
    private readonly serverFileStorageService: ServerFileStorageService,
    private readonly applicationRegistrationService: ApplicationRegistrationService,
  ) {}

  async storeRegistrationAssets({
    applicationRegistrationId,
    manifestApplication,
    readAsset,
    skipAlreadyStoredPaths = false,
  }: {
    applicationRegistrationId: string;
    manifestApplication: ApplicationManifest | undefined;
    readAsset: ReadRegistrationAsset;
    // Set when asset contents are known to be unchanged (same package
    // version): assets that already have a stored file for the same path are
    // not re-downloaded, only missing ones are.
    skipAlreadyStoredPaths?: boolean;
  }): Promise<void> {
    const logoPath = manifestApplication?.logo ?? manifestApplication?.logoUrl;

    const logoFileId = isDefined(logoPath)
      ? await this.storeAssetFile({
          applicationRegistrationId,
          path: logoPath,
          readAsset,
          skipAlreadyStoredPaths,
        })
      : null;

    const registrationBeforeAssetWrite =
      await this.applicationRegistrationRepository.findOne({
        select: { id: true, logoFileId: true },
        where: { id: applicationRegistrationId },
      });

    await this.applicationRegistrationRepository.update(
      applicationRegistrationId,
      { logoFileId } as QueryDeepPartialEntity<ApplicationRegistrationEntity>,
    );

    const haveAssetsChanged =
      !isDefined(registrationBeforeAssetWrite) ||
      registrationBeforeAssetWrite.logoFileId !== logoFileId;

    // Callers broadcast the registration update before this write, so without
    // a second event a client refetching on that event keeps the pre-asset row
    if (haveAssetsChanged) {
      await this.applicationRegistrationService.broadcastApplicationRegistrationUpdatedById(
        applicationRegistrationId,
      );
    }
  }

  private async storeAssetFile({
    applicationRegistrationId,
    path,
    readAsset,
    skipAlreadyStoredPaths,
  }: {
    applicationRegistrationId: string;
    path: string;
    readAsset: ReadRegistrationAsset;
    skipAlreadyStoredPaths: boolean;
  }): Promise<string | null> {
    if (!isStorableAssetPath(path)) {
      return null;
    }

    if (skipAlreadyStoredPaths) {
      const alreadyStoredFileId = await this.findStoredAssetFileId({
        applicationRegistrationId,
        path,
      });

      if (isDefined(alreadyStoredFileId)) {
        return alreadyStoredFileId;
      }
    }

    try {
      const contents = await readAsset(path);

      if (!isDefined(contents)) {
        return this.keepPreviouslyStoredAssetFileId({
          applicationRegistrationId,
          path,
        });
      }

      const { sourceFile, mimeType } = await prepareFileForStorageOrThrow({
        sourceFile: contents,
        resourcePath: path,
      });

      const savedFile = await this.serverFileStorageService.writeServerFile({
        fileFolder: ServerFileFolder.ApplicationRegistration,
        applicationRegistrationId,
        resourcePath: path,
        contents: Buffer.isBuffer(sourceFile)
          ? sourceFile
          : Buffer.from(sourceFile),
        mimeType,
      });

      return savedFile.id;
    } catch (error) {
      this.logger.warn(
        `Failed to store asset "${path}" for registration ${applicationRegistrationId}: ${error.message}`,
      );

      return this.keepPreviouslyStoredAssetFileId({
        applicationRegistrationId,
        path,
      });
    }
  }

  // A transient read/download failure must not clobber a working asset: the
  // file previously stored for the same path is kept. When the path changed,
  // no file exists for it and the asset correctly resolves to null.
  private async keepPreviouslyStoredAssetFileId({
    applicationRegistrationId,
    path,
  }: {
    applicationRegistrationId: string;
    path: string;
  }): Promise<string | null> {
    const previouslyStoredFileId = await this.findStoredAssetFileId({
      applicationRegistrationId,
      path,
    });

    if (isDefined(previouslyStoredFileId)) {
      this.logger.warn(
        `Keeping previously stored file for asset "${path}" of registration ${applicationRegistrationId}`,
      );
    }

    return previouslyStoredFileId;
  }

  private async findStoredAssetFileId({
    applicationRegistrationId,
    path,
  }: {
    applicationRegistrationId: string;
    path: string;
  }): Promise<string | null> {
    try {
      const storedFile = await this.serverFileStorageService.findServerFile({
        fileFolder: ServerFileFolder.ApplicationRegistration,
        applicationRegistrationId,
        resourcePath: path,
      });

      return storedFile?.id ?? null;
    } catch (error) {
      // Only an invalid path means "nothing stored for this path"; transient
      // lookup failures must propagate so a working fileId is never cleared.
      if (error instanceof FileStorageException) {
        return null;
      }

      throw error;
    }
  }
}
