import { IsNull } from 'typeorm';

import { ServerFileFolder } from 'twenty-shared/types';

import { FileStorageExceptionCode } from 'src/engine/core-modules/file-storage/interfaces/file-storage-exception';
import { ServerFileStorageService } from 'src/engine/core-modules/file-storage/services/server-file-storage.service';

describe('public registration files', () => {
  it('requires the current logo relation before reading any bytes', async () => {
    const readFile = jest.fn().mockResolvedValue('stream');
    const existsBy = jest
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const storage = new ServerFileStorageService(
      { getCurrentDriver: () => ({ readFile }) } as never,
      { existsBy } as never,
    );

    jest.spyOn(storage, 'findServerFile').mockResolvedValue({
      id: 'file-id',
      mimeType: 'image/png',
    } as never);

    const request = {
      publicLogoOnly: true,
      applicationRegistrationId: '10812367-41ef-42a3-814b-ee12d69bb88c',
      fileFolder: ServerFileFolder.ApplicationRegistration,
      resourcePath: 'public/image.png',
    };

    await expect(storage.readServerFile(request)).rejects.toMatchObject({
      code: FileStorageExceptionCode.FILE_NOT_FOUND,
    });
    expect(readFile).not.toHaveBeenCalled();
    expect(existsBy).toHaveBeenCalledWith({
      id: 'file-id',
      applicationRegistrationId: request.applicationRegistrationId,
      workspaceId: IsNull(),
      applicationRegistration: { logoFileId: 'file-id' },
    });
    await expect(storage.readServerFile(request)).resolves.toMatchObject({
      stream: 'stream',
    });
    expect(readFile).toHaveBeenCalledTimes(1);
  });
});
