// Negative checks for destinations supplied by this distribution. Do not rewrite user data.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const files = [
  "packages/twenty-front/src/modules/navigation-menu-item/edit/hooks/useNavigationMenuItemAddOptions.tsx",
  "packages/twenty-front/src/modules/settings/data-model/constants/SettingsCompositeFieldTypeConfigs.ts",
  "packages/twenty-sdk/src/sdk/define/application/define-application.ts",
  "packages/twenty-server/src/engine/core-modules/open-api/utils/base-schema.utils.ts",
  "packages/twenty-server/src/engine/workspace-manager/dev-seeder/core/constants/seeder-workspaces.constant.ts",
  "packages/twenty-server/src/engine/workspace-manager/dev-seeder/data/constants/person-data-seeds.constant.ts",
  "packages/twenty-server/src/engine/workspace-manager/dev-seeder/data/constants/pet-data-seeds.constant.ts",
  "packages/twenty-server/src/engine/workspace-manager/standard-objects-prefill-data/utils/prefill-people.util.ts",
  "packages/twenty-server/src/engine/workspace-manager/standard-objects-prefill-data/utils/prefill-workflows.util.ts"
];
for (const file of files) {
  const source = readFileSync(file, 'utf8').split('\n').filter(line=>!line.trimStart().startsWith('//')).join('\n');
  assert.doesNotMatch(source,/twenty\.com|twentyhq\.github\.io|github\.com\/twentyhq|Twenty Api/i,file);
}
const service=readFileSync('packages/twenty-server/src/engine/core-modules/dpa/services/dpa.service.ts','utf8');
assert.doesNotMatch(service,/renderDpaToPdfBuffer|resolveDpa\(|writeFile\(|\.save\(/);
assert.match(service,/signFileByIdUrl/);
assert.doesNotMatch(readFileSync('packages/twenty-server/src/engine/core-modules/auth/services/sign-in-up.service.ts','utf8'),/DpaAgreementEntity|buildDpaAgreementRecord|CLICK_THROUGH/);
console.log('CRM defaults and read-only agreement checks passed');

const recorder = 'packages/twenty-apps/public/call-recorder/src/logic-functions/constants/';
const notice = readFileSync(recorder + 'default-call-recorder-recording-notice-message.ts', 'utf8');
assert.match(notice, /recorded and transcribed/);
assert.match(notice, /tell the host/);
for (const file of [
  recorder + 'default-call-recorder-recording-notice-message.ts',
  recorder + 'default-call-recorder-name.ts',
  '.github/SECURITY.md',
  'packages/twenty-server/src/engine/core-modules/twenty-config/config-variables.ts',
]) {
  assert.doesNotMatch(readFileSync(file, 'utf8'), /twenty\.com/i, file);
}
