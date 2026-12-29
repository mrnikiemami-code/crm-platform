import { GET as activate } from '@/app/api/enterprise/activate/route';
import { POST as checkout } from '@/app/api/enterprise/checkout/route';
import { POST as portal } from '@/app/api/enterprise/portal/route';
import { POST as reissue } from '@/app/api/enterprise/reissue/route';
import { POST as release } from '@/app/api/enterprise/release/route';
import { POST as seats } from '@/app/api/enterprise/seats/route';
import { POST as status } from '@/app/api/enterprise/status/route';
import { POST as validate } from '@/app/api/enterprise/validate/route';
import { getStripeClient } from './stripe-client';

describe('Standalone CRM website Enterprise lock', () => {
  const environment = process.env;
  const fetch = globalThis.fetch;
  const fetchSpy = jest.fn();

  beforeEach(() => {
    process.env = {
      ...environment,
      STRIPE_SECRET_KEY: 'synthetic',
      ENTERPRISE_JWT_PUBLIC_KEY: 'synthetic',
      ENTERPRISE_JWT_PRIVATE_KEY: 'synthetic',
      ENTERPRISE_ADMIN_API_SECRET: 'synthetic',
    };
    fetchSpy.mockClear();
    globalThis.fetch = fetchSpy;
  });

  afterEach(() => {
    process.env = environment;
    globalThis.fetch = fetch;
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['activate', activate],
    ['checkout', checkout],
    ['portal', portal],
    ['reissue', reissue],
    ['release', release],
    ['seats', seats],
    ['status', status],
    ['validate', validate],
  ] as const)(
    'blocks %s before reading the request or contacting Stripe',
    async (_name, handler) => {
      const json = jest.fn();
      const response = await handler({ json } as unknown as Request);

      expect(response.status).toBe(503);
      expect(json).not.toHaveBeenCalled();
    },
  );

  it('rejects direct Stripe client construction with old credentials', () => {
    expect(() => getStripeClient()).toThrow('Enterprise is disabled');
  });
});
