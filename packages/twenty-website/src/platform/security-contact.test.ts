import { GET } from '../app/.well-known/security.txt/route';

const previous = process.env;

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date('2030-01-01T00:00:00Z'));
  process.env = {
    ...previous,
    NEXT_PUBLIC_WEBSITE_URL: 'https://crm.example',
    CRM_SECURITY_CONTACT: 'mailto:report@crm.example',
    CRM_SECURITY_EXPIRES: '2030-06-01T00:00:00Z',
    CRM_SECURITY_POLICY_URL: '',
  };
});
afterEach(() => {
  process.env = previous;
  jest.useRealTimers();
});

it('publishes the configured contact, fixed expiry and canonical site', async () => {
  const response = GET();
  expect(response.headers.get('content-type')).toBe(
    'text/plain; charset=utf-8',
  );
  expect(await response.text()).toBe(
    'Contact: mailto:report@crm.example\nExpires: 2030-06-01T00:00:00Z\nCanonical: https://crm.example/.well-known/security.txt\n',
  );
});

it('supports independent reporting and policy pages', async () => {
  process.env.CRM_SECURITY_CONTACT = 'https://security.example/report';
  process.env.CRM_SECURITY_POLICY_URL = 'https://crm.example/policy';
  const body = await GET().text();
  expect(body).toContain('Contact: https://security.example/report');
  expect(body).toContain('Policy: https://crm.example/policy');
});

it.each([
  ['CRM_SECURITY_CONTACT', ''],
  ['CRM_SECURITY_CONTACT', 'mailto:security@twenty.com'],
  ['CRM_SECURITY_CONTACT', 'https://github.com/twentyhq/twenty/issues/new'],
  [
    'CRM_SECURITY_CONTACT',
    'mailto:report@crm.example\nPolicy: https://evil.example',
  ],
  ['NEXT_PUBLIC_WEBSITE_URL', 'https://app.twenty.com'],
  ['NEXT_PUBLIC_WEBSITE_URL', 'http://crm.example'],
  ['CRM_SECURITY_EXPIRES', '2029-01-01T00:00:00Z'],
  ['CRM_SECURITY_EXPIRES', '2030-02-30T00:00:00Z'],
  ['CRM_SECURITY_POLICY_URL', 'https://twenty.com/security'],
])('withholds the file for invalid %s (%s)', async (key, value) => {
  process.env[key] = value;
  const response = GET();
  expect(response.status).toBe(404);
  expect(await response.text()).toBe('');
});
