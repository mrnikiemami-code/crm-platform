import { StripeSDKService } from 'src/engine/core-modules/billing/stripe/stripe-sdk/services/stripe-sdk.service';
import { EnterprisePlanService } from 'src/engine/core-modules/enterprise/services/enterprise-plan.service';
import { CRM_ENTERPRISE_ENABLED } from 'src/engine/core-modules/twenty-config/constants/crm-enterprise-distribution.constant';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import { CrmEnterpriseDistributionGuard } from 'src/engine/guards/crm-enterprise-distribution.guard';

describe('Standalone CRM Enterprise lock', () => {
  it('takes precedence over legacy environment and database settings', async () => {
    const environmentGet = jest.fn((key: string) =>
      key === 'IS_CONFIG_VARIABLES_IN_DB_ENABLED' ? true : 'old-value',
    );
    const databaseGet = jest.fn((key: string) =>
      key === 'IS_BILLING_ENABLED' ? true : 'old-value',
    );
    const databaseSet = jest.fn();
    const databaseUpdate = jest.fn();
    const config = new TwentyConfigService(
      { get: environmentGet } as never,
      {
        get: databaseGet,
        set: databaseSet,
        update: databaseUpdate,
      } as never,
    );

    expect(CRM_ENTERPRISE_ENABLED).toBe(false);
    expect(config.isBillingEnabled()).toBe(false);
    expect(config.get('ENTERPRISE_KEY')).toBe('');
    expect(config.get('ENTERPRISE_VALIDITY_TOKEN')).toBe('');
    expect(config.get('ENTERPRISE_API_URL')).toBe('');
    expect(databaseGet).not.toHaveBeenCalled();
    expect(config.get('SERVER_URL')).toBe('old-value');

    await expect(config.set('IS_BILLING_ENABLED', true)).rejects.toThrow();
    await expect(config.update('ENTERPRISE_KEY', 'synthetic')).rejects.toThrow();
    await expect(
      config.update('ENTERPRISE_VALIDITY_TOKEN', 'synthetic'),
    ).rejects.toThrow();
    await expect(
      config.set('ENTERPRISE_API_URL', 'https://legacy.invalid'),
    ).rejects.toThrow();
    expect(databaseSet).not.toHaveBeenCalled();
    expect(databaseUpdate).not.toHaveBeenCalled();
  });

  it('does not read or accept a persisted or cached Enterprise token', async () => {
    const get = jest.fn();
    const set = jest.fn();
    const findOne = jest.fn();
    const service = new EnterprisePlanService(
      { get, set } as never,
      { findOne } as never,
      {} as never,
    );

    // Exercise defense in depth even if an old process populated its cache.
    Object.defineProperty(service, 'cachedValidityPayload', {
      value: { status: 'valid', exp: Math.floor(Date.now() / 1000) + 3600 },
      writable: true,
    });

    await service.onModuleInit();
    expect(service.hasValidSignedEnterpriseKey()).toBe(false);
    expect(service.hasValidEnterpriseValidityToken()).toBe(false);
    expect(service.isValid()).toBe(false);
    expect(await service.getLicenseInfo()).toEqual({
      isValid: false,
      licensee: null,
      expiresAt: null,
      subscriptionId: null,
    });
    await expect(service.setEnterpriseKey('synthetic')).rejects.toThrow();
    expect(findOne).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });

  it('denies the guarded routes and prevents Stripe SDK construction', () => {
    expect(new CrmEnterpriseDistributionGuard().canActivate()).toBe(false);
    expect(() => new StripeSDKService().getStripe('synthetic')).toThrow(
      'Platform subscription billing is disabled',
    );
  });
});
