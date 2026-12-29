import assert from 'node:assert/strict';
import { Resolver } from 'node:dns/promises';
import { compose, corefile, kubernetes } from './crm-dns-policy.mjs';
import { BLOCKED_OUTBOUND_DOMAINS } from '../packages/twenty-shared/src/utils/isBlockedOutboundHost.ts';

const ip = '10.96.0.77';
const k = kubernetes(ip, 'crm');
const overlay = compose('172.30.249.10');
assert.throws(() => compose('127.0.0.1'));
assert.throws(() => kubernetes(ip, 'bad namespace'));
assert.throws(() => compose('172.30.249.1'));
for (const client of ['server', 'worker']) {
  assert.deepEqual(overlay.services[client].dns, ['172.30.249.10']);
  assert.deepEqual(k.helm[client], k.patch.spec.template.spec);
  assert.deepEqual(k.helm[client].dnsConfig.nameservers, [ip]);
  assert.equal(k.helm[client].dnsConfig.searches[0], 'crm.svc.cluster.local');
}
assert.equal(k.resolver.items[1].spec.clusterIP, ip);
assert.equal(k.resolver.items[2].spec.template.spec.dnsPolicy, 'ClusterFirst');
assert.equal(k.resolver.items[0].data.Corefile, corefile());
for (const domain of BLOCKED_OUTBOUND_DOMAINS)
  assert(
    corefile()
      .split(' ')
      .includes(domain + ':1053'),
  );
console.log('CRM resolver configuration PASS');

if (process.argv.includes('--isolated')) {
  const resolver = new Resolver({ timeout: 1200, tries: 2 });
  resolver.setServers(['127.0.0.1:1053']);
  for (const domain of BLOCKED_OUTBOUND_DOMAINS) {
    for (const host of [domain, 'Sub.' + domain.toUpperCase() + '.']) {
      for (const type of ['A', 'AAAA', 'TXT']) {
        await assert.rejects(resolver.resolve(host, type), {
          code: 'ENOTFOUND',
        });
      }
    }
  }
  for (const host of [
    'sms.example.test',
    'api.telegram.org',
    'tapi.bale.ai',
    'db.crm.svc.cluster.local',
    'another.workers.dev',
    'agency-twenty.com',
    'twenty.com.example.test',
  ]) {
    assert.deepEqual(await resolver.resolve4(host), ['192.0.2.10']);
  }
  console.log(
    'Offline DNS responses PASS: ' +
      BLOCKED_OUTBOUND_DOMAINS.length +
      ' zones and seven allowed destinations',
  );
}
