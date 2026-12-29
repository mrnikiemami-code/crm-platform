/* @license Enterprise */

import { EnterpriseKeyValidationCronCommand } from 'src/engine/core-modules/enterprise/cron/command/organization-key-validation.cron.command';
import { EnterpriseKeyValidationCronJob } from 'src/engine/core-modules/enterprise/cron/jobs/organization-key-validation.cron.job';
import { EnterprisePlanService } from 'src/engine/core-modules/enterprise/services/enterprise-plan.service';

describe('Offline Enterprise client', () => {
  const fetchSpy = jest.fn().mockRejectedValue(new Error('Unexpected egress'));
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    fetchSpy.mockClear();
    globalThis.fetch = fetchSpy;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    '',
    'https://api.twenty.com/api/enterprise',
    'https://legacy.example',
  ])(
    'does not read configuration or collect metadata for remote operations (%s)',
    async (endpoint) => {
      const get = jest.fn((name: string) =>
        name === 'ENTERPRISE_API_URL' ? endpoint : 'synthetic-key',
      );
      const service = new EnterprisePlanService(
        { get } as never,
        {} as never,
        {} as never,
      );

      expect(await service.refreshValidityToken()).toBe(false);
      expect(await service.reportSeats(7)).toBe(false);
      expect(await service.releaseServerBinding()).toBe(false);
      expect(await service.getSubscriptionStatus()).toBeNull();
      expect(await service.getPortalUrl('/settings')).toBeNull();
      expect(await service.getCheckoutUrl('monthly', 7)).toBeNull();
      expect(get).not.toHaveBeenCalled();
    },
  );

  it('does not grant access for missing or invalid local credentials', async () => {
    const service = new EnterprisePlanService(
      { get: () => 'invalid' } as never,
      { findOne: async () => null } as never,
      {} as never,
    );

    await service.onModuleInit();
    expect(service.isValid()).toBe(false);
    expect(service.hasValidSignedEnterpriseKey()).toBe(false);
    expect((await service.getLicenseInfo()).isValid).toBe(false);
  });

  it('does not enqueue new checks and accepts stale jobs without services', async () => {
    await new EnterpriseKeyValidationCronCommand().run();
    await new EnterpriseKeyValidationCronJob().handle();
  });
});
