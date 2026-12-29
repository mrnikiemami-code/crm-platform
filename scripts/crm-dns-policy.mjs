// Node 24. Generate overlays only. No deployment or host resolver changes.
import { isIPv4 } from 'node:net';
import { pathToFileURL } from 'node:url';
import { BLOCKED_OUTBOUND_DOMAINS } from '../packages/twenty-shared/src/utils/isBlockedOutboundHost.ts';

export const image = 'coredns/coredns:1.12.1';

export function corefile() {
  const zones = BLOCKED_OUTBOUND_DOMAINS.map((domain) => domain + ':1053').join(
    ' ',
  );
  return [
    zones + ' {',
    '  template ANY ANY {',
    '    rcode NXDOMAIN',
    '  }',
    '}',
    '.:1053 {',
    '  errors',
    '  health :8080',
    '  ready :8181',
    '  forward . /etc/resolv.conf',
    '  reload',
    '}',
    '',
  ].join('\n');
}

function address(ip) {
  if (!isIPv4(ip) || /^(?:0|127|22[4-9]|23\d|24\d|25[0-5])\./.test(ip))
    throw Error(
      'Specify the reserved unicast IPv4 address of the private CRM resolver',
    );
  return ip;
}

export function compose(ip) {
  address(ip);
  const suffix = Number(ip.split('.')[3]);
  if (suffix < 2 || suffix > 254)
    throw Error('Reserve an address between .2 and .254 in a free /24');
  const client = {
    networks: ['default', 'crm-resolver'],
    dns: [ip],
    depends_on: { 'crm-dns': { condition: 'service_started' } },
  };
  return {
    services: {
      server: client,
      worker: client,
      'crm-dns': {
        image,
        restart: 'unless-stopped',
        read_only: true,
        command: ['-conf', '/etc/coredns/Corefile'],
        networks: { 'crm-resolver': { ipv4_address: ip } },
        configs: [
          { source: 'crm-dns-corefile', target: '/etc/coredns/Corefile' },
        ],
      },
    },
    configs: {
      'crm-dns-corefile': { content: corefile().replaceAll(':1053', ':53') },
    },
    networks: {
      'crm-resolver': {
        ipam: {
          config: [{ subnet: ip.slice(0, ip.lastIndexOf('.') + 1) + '0/24' }],
        },
      },
    },
  };
}

export function kubernetes(ip, namespace, clusterDomain = 'cluster.local') {
  address(ip);
  const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  if (
    !namespace ||
    !label.test(namespace) ||
    clusterDomain.length > 200 ||
    !clusterDomain.split('.').every((x) => label.test(x))
  )
    throw Error('Specify the CRM namespace and cluster DNS suffix');
  const metadata = { name: 'crm-dns', namespace };
  const labels = { 'app.kubernetes.io/name': 'crm-dns' };
  const ports = ['UDP', 'TCP'].map((protocol) => ({
    name: 'dns-' + protocol.toLowerCase(),
    protocol,
    port: 53,
    targetPort: 1053,
  }));
  const resolver = {
    apiVersion: 'v1',
    kind: 'List',
    items: [
      {
        apiVersion: 'v1',
        kind: 'ConfigMap',
        metadata,
        data: { Corefile: corefile() },
      },
      {
        apiVersion: 'v1',
        kind: 'Service',
        metadata,
        spec: { clusterIP: ip, selector: labels, ports },
      },
      {
        apiVersion: 'apps/v1',
        kind: 'Deployment',
        metadata,
        spec: {
          replicas: 2,
          selector: { matchLabels: labels },
          template: {
            metadata: { labels },
            spec: {
              automountServiceAccountToken: false,
              dnsPolicy: 'ClusterFirst',
              securityContext: {
                runAsNonRoot: true,
                runAsUser: 65532,
                seccompProfile: { type: 'RuntimeDefault' },
              },
              containers: [
                {
                  name: 'dns',
                  image,
                  args: ['-conf', '/etc/coredns/Corefile'],
                  securityContext: {
                    allowPrivilegeEscalation: false,
                    readOnlyRootFilesystem: true,
                    capabilities: { drop: ['ALL'] },
                  },
                  resources: {
                    requests: { cpu: '20m', memory: '32Mi' },
                    limits: { memory: '128Mi' },
                  },
                  readinessProbe: { httpGet: { path: '/ready', port: 8181 } },
                  livenessProbe: { httpGet: { path: '/health', port: 8080 } },
                  volumeMounts: [
                    {
                      name: 'config',
                      mountPath: '/etc/coredns',
                      readOnly: true,
                    },
                  ],
                },
              ],
              volumes: [{ name: 'config', configMap: { name: 'crm-dns' } }],
            },
          },
        },
      },
    ],
  };
  const client = {
    dnsPolicy: 'None',
    dnsConfig: {
      nameservers: [ip],
      searches: [
        namespace + '.svc.' + clusterDomain,
        'svc.' + clusterDomain,
        clusterDomain,
      ],
      options: [{ name: 'ndots', value: '1' }],
    },
  };
  return {
    resolver,
    helm: { server: client, worker: client },
    patch: { spec: { template: { spec: client } } },
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [mode, ip, ns, suffix] = process.argv.slice(2);
  if (mode === 'corefile') process.stdout.write(corefile());
  else if (mode === 'image') console.log(image);
  else if (mode === 'compose')
    console.log(JSON.stringify(compose(ip), null, 2));
  else if (['resolver', 'helm', 'patch'].includes(mode))
    console.log(JSON.stringify(kubernetes(ip, ns, suffix)[mode], null, 2));
  else
    throw Error(
      'Use corefile, image, compose IP, or resolver/helm/patch IP NAMESPACE [CLUSTER_DOMAIN]',
    );
}
