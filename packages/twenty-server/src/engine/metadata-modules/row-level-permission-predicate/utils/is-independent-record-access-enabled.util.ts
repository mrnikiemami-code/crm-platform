import { FeatureFlagKey } from 'twenty-shared/types';

import { type WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';

// This opt-in controls the independently implemented Record Access feature
// for one workspace. It does not change the enterprise plan or entitlement.
export const isIndependentRecordAccessEnabled = async (
  workspaceCacheService: Pick<WorkspaceCacheService, 'getOrRecompute'>,
  workspaceId: string,
): Promise<boolean> => {
  const { featureFlagsMap } = await workspaceCacheService.getOrRecompute(
    workspaceId,
    ['featureFlagsMap'],
  );

  return (
    featureFlagsMap[FeatureFlagKey.IS_INDEPENDENT_RECORD_ACCESS_ENABLED] === true
  );
};
