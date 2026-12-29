// Actual SDK renderer and manifest application, using lockfile-pinned Sharp.
// No install/publish, no real application files; all generated files are temporary.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { build } from 'esbuild';
import sharp from 'sharp';
const repo=resolve(process.argv[2]??'.');
const sdk=join(repo,'packages/twenty-sdk/src');
const shared=join(repo,'packages/twenty-shared/src');
const cover=join(sdk,'cli/utilities/build/cover');
const req=createRequire(import.meta.url);
const scratch=mkdtempSync(join(tmpdir(),'crm-r13-sdk-'));
after(()=>rmSync(scratch,{recursive:true,force:true}));
mkdirSync(join(scratch,'assets'));
copyFileSync(join(cover,'assets/halftone-backdrop.png'),join(scratch,'assets/halftone-backdrop.png'));
const result=await build({
  stdin:{contents:`export * from "${join(cover,'generate-cover-image.ts')}"; export * from "${join(cover,'apply-generated-cover.ts')}"; export * from "${join(cover,'generated-cover-path.ts')}";`,resolveDir:repo},
  bundle:true,platform:'node',format:'cjs',write:false,
  plugins:[{name:'actual-source',setup(b){
    b.onResolve({filter:/^(sharp|@sniptt\/guards)$/},({path})=>({path:req.resolve(path),external:true}));
    b.onResolve({filter:/^twenty-shared\/(application|utils)$/},({path})=>({path:path.endsWith('/application')?join(shared,'application/constants/AssetDirectory.ts'):join(shared,'utils/validation/isDefined.ts')}));
    b.onResolve({filter:/^@\//},({path,importer})=>({path:join(importer.startsWith(shared)?shared:sdk,path.slice(2)+'.ts')}));
  }}],
});
const output=join(scratch,'cover.cjs');
writeFileSync(output,result.outputFiles[0].contents);
const {generateCoverImage,applyGeneratedCover,GENERATED_COVER_PATH}=req(output);
const logo=await sharp({create:{width:200,height:200,channels:4,background:{r:108,g:92,b:224,alpha:1}}}).png().toBuffer();
test('actual Sharp output: neutral CRM mark, third-party tile, dimensions and determinism',async()=>{
  const first=await generateCoverImage({logoBuffer:logo});
  assert.deepEqual(await generateCoverImage({logoBuffer:logo}),first);
  const meta=await sharp(first).metadata();
  assert.equal(meta.width,1388);assert.equal(meta.height,858);assert.equal(meta.format,'png');
  const {data,info}=await sharp(first).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const pixel=(x,y)=>[...data.subarray((y*info.width+x)*info.channels,(y*info.width+x)*info.channels+3)];
  const crm=(x,y)=>pixel(Math.round(798+x*3.9),Math.round(351+y*3.9));
  const color=(actual,expected)=>assert.ok(actual.every((channel,index)=>Math.abs(channel-expected[index])<=3),JSON.stringify({actual,expected}));
  color(crm(18,12),[255,255,255]);
  color(crm(18,20),[15,118,110]);
  color(crm(25,28),[255,255,255]);
  color(crm(27,20),[15,118,110]);
  color(pixel(500,420),[108,92,224]);
});
test('actual manifest pipeline preserves custom gallery, missing/remote logos, IDs and asset contract',async()=>{
  const appPath=join(scratch,'fixture-app');
  mkdirSync(join(appPath,'public'),{recursive:true});
  writeFileSync(join(appPath,'public/logo.png'),logo);
  const base={application:{name:'Synthetic app',universalIdentifier:'fixture-app',logo:'public/logo.png'},publicAssets:[{filePath:'public/logo.png'}]};
  const result=await applyGeneratedCover({appPath,manifest:base});
  assert.equal(result.manifest.application.universalIdentifier,base.application.universalIdentifier);
  assert.equal(result.manifest.application.logo,base.application.logo);
  assert.equal(GENERATED_COVER_PATH,'public/cover.generated.png');
  assert.deepEqual(result.manifest.application.galleryImages,[GENERATED_COVER_PATH]);
  assert.equal(result.manifest.publicAssets.length,2);
  assert.deepEqual(result.manifest.publicAssets[1],{filePath:GENERATED_COVER_PATH,fileName:'cover.generated.png',fileType:'png',checksum:null});
  assert.equal(result.generatedAssets[0].relativePath,GENERATED_COVER_PATH);
  assert.deepEqual(result.generatedAssets[0].content,await generateCoverImage({logoBuffer:logo}));
  for(const patch of [{galleryImages:['public/custom.png']},{logo:'https://example.invalid/logo.png'},{logo:'public/missing.png'},{logo:undefined}]){
    const manifest={...base,application:{...base.application,...patch}};
    assert.deepEqual(await applyGeneratedCover({appPath,manifest}),{manifest,generatedAssets:[]});
  }
});
