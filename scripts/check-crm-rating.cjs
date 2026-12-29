const fs = require('fs'),
  assert = require('node:assert/strict'),
  { build } = require('esbuild'),
  { chromium } = require('playwright-core'),
  { transform } = require('@svgr/core'),
  { resolve } = require('path');
(async () => {
  // Bundle only the generated star exports, the real SVGs and RatingInput.
  // Inject a small theme, styling and field-clear fixture. No CRM server is needed.
  const root = resolve(process.argv[2] || '.');
  const ui = resolve(root, 'packages/twenty-ui/src');
  const index = fs
    .readFileSync(ui + '/icon/index.ts', 'utf8')
    .split('\n')
    .filter((l) => /^export \{ Icon(Crm|Twenty)Star/.test(l))
    .join('\n');
  const result = await build({
    nodePaths: [resolve('node_modules')],
    stdin: {
      resolveDir: root,
      loader: 'jsx',
      contents: `
import { createRoot } from 'react-dom/client';
import {flushSync} from 'react-dom';
import {RatingInput} from './packages/twenty-front/src/modules/ui/field/input/components/RatingInput.tsx';
import * as icons from 'twenty-ui/icon';
window.same = ['','Filled'].every(suffix => {
 const current = icons['IconCrmStar'+suffix];
 const legacy = icons['IconTwentyStar'+suffix];
 return typeof current === 'function' && (legacy === undefined || legacy === current);
});
window.events=[];
const root=createRoot(document.body);
window.render=readonly=>flushSync(()=>root.render(<RatingInput value="RATING_2" readonly={readonly} onChange={v=>window.events.push(v)}/>));
window.render(false);`,
    },
    jsx: 'automatic',
    bundle: true,
    write: false,
    plugins: [
      {
        name: 'test',
        setup(b) {
          b.onResolve({ filter: /^@assets/ }, (a) => ({
            path: ui + '/' + a.path.slice(1).split('?')[0],
            namespace: 'svg',
          }));
          b.onLoad({ filter: /.*/, namespace: 'svg' }, (a) => ({
            contents: transform.sync(
              fs.readFileSync(a.path, 'utf8'),
              { plugins: ['@svgr/plugin-jsx'], jsxRuntime: 'automatic' },
              { componentName: 'Svg' },
            ),
            loader: 'jsx',
            resolveDir: ui,
          }));
          b.onResolve(
            { filter: /^(twenty-|@linaria|@lingui|@ui|@\/)/ },
            (a) => ({ path: a.path, namespace: 'fixture' }),
          );
          b.onLoad({ filter: /.*/, namespace: 'fixture' }, (a) => {
            if (a.path === 'twenty-ui/icon')
              return { contents: index, resolveDir: ui + '/icon' };
            if (a.path === 'twenty-shared/constants')
              return {
                contents: fs.readFileSync(
                  resolve(
                    root,
                    'packages/twenty-shared/src/constants/RatingValues.ts',
                  ),
                  'utf8',
                ),
                loader: 'ts',
              };
            return {
              resolveDir: ui,
              contents: `import {createContext} from 'react';export const t=([s])=>s, styled={div:()=>'div'},useClearField=()=>()=>window.events.push('clear'),themeCssVariables={font:{color:{secondary:'red'}},background:{quaternary:'gray'}},useTheme=()=>({icon:{stroke:{md:1.5}}}),ThemeContext=createContext({theme:{icon:{size:{md:18}}}});`,
            };
          });
        },
      },
    ],
  });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  try {
    const page = await browser.newPage();
    let requests = 0;
    await page.route('**/*', (route) => {
      requests++;
      return route.abort();
    });
    await page.setContent('<body></body>');
    await page.addScriptTag({ content: result.outputFiles[0].text });
    assert.equal(await page.evaluate(() => window.same), true);
    const stars = page.locator('svg');
    assert.equal(await stars.count(), 5);
    assert.equal(await stars.first().getAttribute('width'), '18');
    const slider = page.getByRole('slider');
    assert.equal(await slider.getAttribute('aria-valuenow'), '2');
    await stars.nth(3).hover();
    await page.waitForSelector('[aria-valuenow="4"]');
    await stars.nth(3).click();
    await stars.nth(1).click();
    await page.evaluate(() => window.render(true));
    await stars.nth(4).click();
    assert.deepEqual(await page.evaluate(() => window.events), [
      'RATING_4',
      'clear',
    ]);
    assert.equal(requests, 0);
    console.log(
      'PASS alias identity, rating count, size, initial value, hover, click, clear, read-only, zero requests',
    );
  } finally {
    await browser.close();
  }
})();
