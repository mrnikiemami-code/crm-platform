/** @jest-environment node */
import { createServer } from 'node:http';
import { once } from 'node:events';
import { type AddressInfo } from 'node:net';

import { POST as brief } from '@/app/api/client-brief/route';
import { POST as application } from '@/app/api/partner-application/route';
import { fetchPartnerJson } from '@/platform/http/fetch-partner-json';

import { partnersApiFetch } from './partners-api-fetch';

const previousEnv = process.env;

beforeEach(() => {
  process.env = { ...previousEnv };
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  process.env = previousEnv;
  jest.restoreAllMocks();
});

it('blocks vendor hosts, invalid paths and mixed config pairs before dispatch', async () => {
  const dispatch = jest
    .spyOn(global, 'fetch')
    .mockRejectedValue(new Error('unexpected dispatch'));
  process.env.TWENTY_PARTNERS_API_URL = 'https://legacy.example';
  process.env.TWENTY_PARTNERS_API_KEY = 'old';
  process.env.CRM_PARTNERS_API_URL = 'https://directory.example';
  delete process.env.CRM_PARTNERS_API_KEY;
  await expect(partnersApiFetch('/s/partners')).rejects.toThrow();
  process.env.CRM_PARTNERS_API_KEY = 'new';
  await expect(partnersApiFetch('//other.example')).rejects.toThrow();
  process.env.CRM_PARTNERS_API_URL = 'https://app.twenty.com';
  await expect(partnersApiFetch('/s/partners')).rejects.toThrow();
  expect(dispatch).not.toHaveBeenCalled();
});

it('exercises directory, signed webhooks, redirects and slow response bodies on loopback', async () => {
  const hits: string[] = [];
  let leaked = 0;
  const sink = createServer((_req, res) => {
    leaked++;
    res.end('unexpected');
  });
  sink.listen(0, '127.0.0.1');
  await once(sink, 'listening');
  const target = 'http://127.0.0.1:' + (sink.address() as AddressInfo).port;
  const receiver = createServer(async (req, res) => {
    const path = req.url ?? '';
    hits.push(path);
    if (path.startsWith('/redirect')) {
      res.writeHead(307, { Location: target });
      res.end();
      return;
    }
    if (path === '/slow') {
      res.writeHead(200);
      res.flushHeaders();
      return;
    }
    if (path.startsWith('/crm/s/')) {
      if (req.headers.authorization !== 'Bearer fixture') {
        res.writeHead(401);
        res.end('sensitive upstream response');
        return;
      }
      res.end(JSON.stringify({ partners: [] }));
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    res.end(
      JSON.stringify({
        ok:
          req.headers['x-application-secret'] === 'form-secret' &&
          body.includes('fixture@example.org'),
      }),
    );
  });
  try {
    receiver.listen(0, '127.0.0.1');
    await once(receiver, 'listening');
    const root = 'http://127.0.0.1:' + (receiver.address() as AddressInfo).port;
    process.env.CRM_PARTNERS_API_URL = root + '/crm/';
    process.env.CRM_PARTNERS_API_KEY = 'fixture';
    expect(await partnersApiFetch('/s/partners')).toEqual({ partners: [] });
    process.env.TWENTY_PARTNERS_API_URL = root + '/crm';
    process.env.TWENTY_PARTNERS_API_KEY = 'fixture';
    delete process.env.CRM_PARTNERS_API_URL;
    delete process.env.CRM_PARTNERS_API_KEY;
    expect(await partnersApiFetch('/s/partner-by-slug?slug=acme')).toEqual({
      partners: [],
    });
    process.env.CRM_PARTNERS_API_URL = root + '/crm';
    process.env.CRM_PARTNERS_API_KEY = 'wrong';
    await expect(partnersApiFetch('/s/partners')).rejects.toThrow(
      /^Partners API: upstream$/,
    );
    process.env.CRM_PARTNERS_API_URL = root + '/redirect';
    await expect(partnersApiFetch('/s/partners')).rejects.toThrow();
    const send = (data: object) =>
      new Request(root, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, email: 'fixture@example.org' }),
      });
    const briefData = {
      firstName: 'Jane',
      lastName: 'Smith',
      companyName: 'Example',
      need: 'Migrate from previous system',
    };
    process.env.CLIENT_BRIEF_SECRET = 'form-secret';
    process.env.PARTNER_APPLICATION_SECRET = 'form-secret';
    process.env.CLIENT_BRIEF_WEBHOOK_URL = root + '/brief?signature=a%2Bb%3D';
    process.env.PARTNER_APPLICATION_WEBHOOK_URL = root + '/apply';
    expect((await brief(send(briefData))).status).toBe(200);
    expect(
      (
        await application(
          send({
            name: 'Ada Lovelace',
            company: 'Analytical Engines',
            website: 'https://analytical.example/',
            city: 'London',
            hourlyRate: 150,
            projectBudgetMin: 5000,
            twentyExperience: ['WORKFLOWS'],
            twentyExperienceNotes:
              'Synthetic migration and integration project with scheduled reports, a custom dashboard and review workflows. '.repeat(
                2,
              ),
            twentyExperienceProofLink: 'https://www.loom.com/share/example',
          }),
        )
      ).status,
    ).toBe(200);
    expect(hits).toContain('/brief?signature=a%2Bb%3D');
    process.env.CLIENT_BRIEF_WEBHOOK_URL = root + '/redirect';
    expect((await brief(send(briefData))).status).toBe(502);
    expect(await fetchPartnerJson(root + '/slow', {}, 100)).toEqual({
      ok: false,
      error: 'timeout',
    });
    expect(leaked).toBe(0);
  } finally {
    receiver.close();
    receiver.closeAllConnections();
    sink.close();
    sink.closeAllConnections();
  }
});
