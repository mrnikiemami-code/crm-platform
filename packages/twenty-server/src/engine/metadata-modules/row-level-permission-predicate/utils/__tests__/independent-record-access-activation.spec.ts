import { FeatureFlagKey } from 'twenty-shared/types';

import { BillingEntitlementKey } from 'src/engine/core-modules/billing/enums/billing-entitlement-key.enum';
import { buildBillingEntitlementStateLockKey } from 'src/engine/core-modules/billing/utils/build-billing-entitlement-state-lock-key.util';
import { FeatureFlagService } from 'src/engine/core-modules/feature-flag/services/feature-flag.service';
import { RowLevelPermissionPredicateGroupService } from 'src/engine/metadata-modules/row-level-permission-predicate/services/row-level-permission-predicate-group.service';
import { RowLevelPermissionPredicateService } from 'src/engine/metadata-modules/row-level-permission-predicate/services/row-level-permission-predicate.service';

const FLAG = FeatureFlagKey.IS_INDEPENDENT_RECORD_ACCESS_ENABLED;
const ENABLED_WORKSPACE = 'enabled-workspace';
const OTHER_WORKSPACE = 'other-workspace';

describe('independent record access activation', () => {
  const cache = {
    getOrRecompute: jest.fn(async (workspaceId: string) => ({
      featureFlagsMap:
        workspaceId === ENABLED_WORKSPACE ? { [FLAG]: true } : {},
    })),
    invalidateAndRecompute: jest.fn(),
  };
  const license = { isValid: jest.fn(() => false) };
  const billing = { hasEntitlement: jest.fn(async () => false) };
  const repository = {
    count: jest.fn(async () => 1),
    delete: jest.fn(async () => undefined),
  };
  const predicates = Object.assign(
    Object.create(RowLevelPermissionPredicateService.prototype),
    {
      workspaceCacheService: cache,
      enterprisePlanService: license,
      billingService: billing,
    },
  ) as RowLevelPermissionPredicateService;
  const groups = Object.assign(
    Object.create(RowLevelPermissionPredicateGroupService.prototype),
    {
      workspaceCacheService: cache,
      enterprisePlanService: license,
      billingService: billing,
      rowLevelPermissionPredicateGroupRepository: repository,
    },
  ) as RowLevelPermissionPredicateGroupService;

  const checkFeature = [
    (workspaceId: string) =>
      predicates['hasRowLevelPermissionFeature'](workspaceId),
    (workspaceId: string) =>
      groups['hasRowLevelPermissionFeature'](workspaceId),
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    license.isValid.mockReturnValue(false);
    billing.hasEntitlement.mockResolvedValue(false);
  });

  it('activates both metadata services only for the opted-in workspace', async () => {
    for (const isEnabled of checkFeature) {
      await expect(isEnabled(ENABLED_WORKSPACE)).resolves.toBe(true);
    }
    expect(license.isValid).not.toHaveBeenCalled();
    expect(billing.hasEntitlement).not.toHaveBeenCalled();

    for (const isEnabled of checkFeature) {
      await expect(isEnabled(OTHER_WORKSPACE)).resolves.toBe(false);
    }
    expect(billing.hasEntitlement).toHaveBeenCalledWith(
      OTHER_WORKSPACE,
      BillingEntitlementKey.RLS,
    );
  });

  it('preserves the legacy two-control path outside the opted-in workspace', async () => {
    for (const [valid, entitled, expected] of [
      [false, true, false],
      [true, false, false],
      [true, true, true],
    ]) {
      license.isValid.mockReturnValue(valid);
      billing.hasEntitlement.mockResolvedValue(entitled);

      for (const isEnabled of checkFeature) {
        await expect(isEnabled(OTHER_WORKSPACE)).resolves.toBe(expected);
      }
    }
  });

  it('does not let billing reconciliation delete independent rules', async () => {
    await groups.deleteAllRowLevelPermissionPredicateGroups(ENABLED_WORKSPACE);
    expect(repository.count).not.toHaveBeenCalled();
    expect(repository.delete).not.toHaveBeenCalled();

    await groups.deleteAllRowLevelPermissionPredicateGroups(OTHER_WORKSPACE);
    expect(repository.delete).toHaveBeenCalledWith(OTHER_WORKSPACE, {});
    expect(cache.invalidateAndRecompute).toHaveBeenCalledWith(OTHER_WORKSPACE, [
      'rolesPermissions',
      'flatRowLevelPermissionPredicateMaps',
      'flatRowLevelPermissionPredicateGroupMaps',
    ]);
  });

  it('serializes only the independent flag with billing cleanup', async () => {
    const featureFlagRepository = {
      findOne: jest.fn(async () => null),
      upsertAndReturnOne: jest.fn(async () => ({ value: true })),
    };
    const withLock = jest.fn(async (action: () => Promise<unknown>) =>
      action(),
    );
    const service = Object.assign(Object.create(FeatureFlagService.prototype), {
      featureFlagRepository,
      workspaceCacheService: cache,
      cacheLockService: { withLock },
    }) as FeatureFlagService;

    await service.upsertWorkspaceFeatureFlag({
      workspaceId: ENABLED_WORKSPACE,
      featureFlag: FLAG,
      value: true,
    });
    expect(withLock).toHaveBeenCalledWith(
      expect.any(Function),
      buildBillingEntitlementStateLockKey(ENABLED_WORKSPACE),
      expect.any(Object),
    );

    withLock.mockClear();
    await service.upsertWorkspaceFeatureFlag({
      workspaceId: OTHER_WORKSPACE,
      featureFlag: FeatureFlagKey.IS_RECORD_SHARING_ENABLED,
      value: true,
    });
    expect(withLock).not.toHaveBeenCalled();
  });
});
