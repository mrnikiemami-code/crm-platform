export class WorkspaceMigrationRefusal extends Error {
  constructor(
    readonly kind: 'conflict' | 'dependency',
    readonly universalIdentifier: string,
  ) {
    super(
      kind === 'conflict'
        ? 'WORKSPACE_MIGRATION_SOURCE_CONFLICT'
        : 'RECORD_ACCESS_ACTIVE_POLICY_CANNOT_BE_DROPPED',
    );
  }
}
