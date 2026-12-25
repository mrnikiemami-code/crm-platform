import { type QueryRunner } from 'typeorm';

export const acquireWorkspaceMetadataWriteLock = async (
  queryRunner: QueryRunner,
  workspaceId: string,
): Promise<void> => {
  await queryRunner.query(
    'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
    [`workspace-metadata-write:${workspaceId}`],
  );
};
