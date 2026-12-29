// Verify exact distributable asset sources and compatibility classifications.
// Browser/build checks are separate; this is not an assertion about old screenshots.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const front = 'packages/twenty-front';
const website = 'packages/twenty-website';
const read = path => readFileSync(path);
const text = path => read(path).toString('utf8');
const web = path => join(website, path);
const publicFile = path => web(join('public', path));
const retired = [
  'images/core/logo.svg', 'images/og/default.png', 'images/halftone/environment.jpg',
  'images/shared/companies/logos/twenty.svg', 'images/shared/halftone/twenty-logo.svg',
  'models/footer.glb', 'models/why-twenty-hero.glb', 'images/readme',
];

test('approved product mark, versioned web images and archive boundaries', () => {
  assert.deepEqual(read(publicFile('crm.svg')), read(join(front, 'public/crm.svg')));
  for (const path of retired) assert.ok(!existsSync(publicFile(path)), path);
  assert.ok(existsSync(web('archive/upstream-readme/github-cover-dark.webp')));
  assert.equal(readdirSync(web('archive/upstream-readme')).length, 37);
  const og = read(publicFile('images/og/crm-default.png'));
  assert.equal(og.toString('hex',0,8), '89504e470d0a1a0a');
  assert.equal(og.readUInt32BE(16),1200); assert.equal(og.readUInt32BE(20),630);
  const ico = read(web('src/app/favicon.ico'));
  assert.equal(ico.readUInt16LE(2),1); assert.equal(ico.readUInt16LE(4),9);
  const jpeg = read(publicFile('images/halftone/crm-environment.jpg'));
  const embedded = text(web('src/platform/visuals/halftone-studio/engine/glass-environment-data.ts')).match(/data:image\/jpeg;base64,([^']+)/)[1];
  assert.deepEqual(Buffer.from(embedded,'base64'),jpeg);
  assert.equal(jpeg.toString('hex',0,2),'ffd8');
});

test('standalone self-contained CRM model and actual consumer configuration', () => {
  const glb = read(publicFile('models/crm-mark.glb'));
  assert.equal(glb.toString('ascii',0,4),'glTF');
  assert.equal(glb.readUInt32LE(4),2); assert.equal(glb.readUInt32LE(8),glb.length);
  const size = glb.readUInt32LE(12);
  const data = JSON.parse(glb.toString('utf8',20,20+size));
  assert.equal(glb.toString('ascii',16,20),'JSON');
  assert.equal(glb.toString('ascii',24+size,28+size),'BIN\0');
  assert.equal(data.buffers.length,1); assert.equal(data.buffers[0].uri,undefined);
  assert.equal(data.images,undefined); assert.equal(data.meshes.length,1);
  assert.equal(data.meshes[0].name,'CRM mark');
  const bin = 28 + size;
  assert.equal(glb.readUInt32LE(20+size),data.buffers[0].byteLength);
  const positions = data.accessors[0], normals = data.accessors[1], indices = data.accessors[2];
  assert.ok(positions.count > 1000 && positions.count === normals.count);
  for (let i=0;i<positions.count*3;i++) assert.ok(Number.isFinite(glb.readFloatLE(bin+i*4)));
  for (let i=0;i<indices.count;i++) assert.ok(glb.readUInt16LE(bin+data.bufferViews[2].byteOffset+i*2) < positions.count);
  for (const file of ['src/sections/footer/footer-backdrop-config.ts','src/sections/why-twenty-hero/why-twenty-visual-config.ts']) {
    assert.match(text(web(file)),/modelUrl: '\/models\/crm-mark\.glb'/);
  }
  assert.match(text(web('src/platform/visuals/halftone/halftone-materials.ts')),/\/images\/halftone\/crm-environment\.jpg/);
  assert.match(text(web('src/platform/visuals/halftone-studio/studio/HalftoneStudio.tsx')),/DEFAULT_IMAGE_ASSET_PATH = '\/crm\.svg'/);
  assert.match(text(web('src/app-preview/primitives/PreviewIcon.tsx')),/<CrmLogo sizePx=/);
  assert.match(text(web('src/icons/TwentyLogo.tsx')),/CrmLogo as TwentyLogo/);
  assert.doesNotMatch(text(web('src/app-preview/data/shared-asset-urls.ts')), /twenty\.com/);
});

test('third-party integration logos unchanged; ancillary source is not the core image', () => {
  for (const [service,title] of [['discord','Discord'],['fireflies','Fireflies']]) {
    const logo = text(`packages/twenty-apps/public/${service}/public/twenty-${service}.svg`);
    assert.ok(logo.includes(`<title>${title}</title>`));
    assert.doesNotMatch(logo,/twenty|https?:\/\/(?!www\.w3\.org\/2000\/svg)/i);
  }
  const docker = text('packages/twenty-docker/twenty/Dockerfile');
  assert.match(docker,/COPY --chown=1000 --from=twenty-front-build \/app\/packages\/twenty-front\/build \/app\/packages\/twenty-server\/dist\/front/);
  assert.doesNotMatch(docker,/^COPY[^\n]*(twenty-companion|twenty-agent-skills|twenty-docs|twenty-apps\/public)/m);
  assert.match(text('.dockerignore'),/packages\/twenty-agent-skills\/\.codex-plugin/);
  assert.match(text('.github/workflows/ci-agent-skills.yaml'),/CRM_AGENT_SKILLS_PUBLISH_ENABLED/);
});

test('login, onboarding, workspace sidebar and application connection use the approved local mark', () => {
  for (const relative of [
    'auth/components/Logo.tsx',
    'onboarding/components/OnboardingPulsingLogo.tsx',
    'onboarding/components/import-contacts/OnboardingImportPreviewSyncBadge.tsx',
    'ui/navigation/navigation-drawer/constants/DefaultWorkspaceLogo.ts',
    'applications/components/AppConnectionHeader.tsx',
  ]) assert.match(text(join(front,'src/modules',relative)),/\/crm\.svg/);
});
