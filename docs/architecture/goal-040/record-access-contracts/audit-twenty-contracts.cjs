// Run from the CRM worktree with the project's installed TypeScript.
// node audit-twenty-contracts.cjs > contracts.json  (or yarn node for PnP)
// Input: tracked TypeScript files as they exist on disk. Output: JSON on stdout only.
'use strict';
const fs=require('node:fs'), path=require('node:path'), cp=require('node:child_process');
const git=(...args)=>cp.execFileSync('git',args,{encoding:'utf8',maxBuffer:64*1024*1024});
const root=git('rev-parse','--show-toplevel').trim();
process.chdir(root);
const ts=require(require.resolve('typescript',{paths:[path.join(root,'packages/twenty-server'),root]}));
const head=git('rev-parse','HEAD').trim();
const files=git('ls-files','-z','--','packages').split('\0').filter(p=>/\.[cm]?tsx?$/.test(p));
const out={head,typescript:ts.version,scope:'Tracked working files in packages; includes tests and non-RLS Enterprise modules. No application code executed.',filesScanned:0,skipped:[],enterprise:[],references:[]};
const focus=/row[-_]?level[-_]?permission|record[-_]?level[-_]?permission|row[-_]?access[-_]?policy|record[-_]?share|record[-_]?sharing|record[-_]?access|\bRLS\b|RLSPredicates|rls-row|rls-predicate|workspace-member-predicate/i;
for(const p of files){
 if(!fs.existsSync(p)||!fs.lstatSync(p).isFile()){out.skipped.push(p);continue}
 const s=fs.readFileSync(p,'utf8');out.filesScanned++;
 const tagged=/^\s*\/\*+\s*@license\s+Enterprise\b/m.test(s);
 if(!tagged&&!focus.test(p)&&!focus.test(s))continue;
 const line=n=>sf.getLineAndCharacterOfPosition(n.getStart(sf)).line+1;
 const sf=ts.createSourceFile(p,s,ts.ScriptTarget.Latest,true);
 const record={path:p,rlsCandidate:focus.test(p)||focus.test(s),parseErrors:sf.parseDiagnostics.map(e=>e.code),functions:[],data:[],imports:[]};
 const text=n=>n?.getText(sf).replace(/\s+/g,' ').trim();
 function walk(n,owner){
  if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n)){
   const spec=n.moduleSpecifier?.text;
   if(spec&&(tagged||focus.test(n.getText(sf))))record.imports.push({line:line(n),spec});
  }
  if(ts.isClassDeclaration(n)||ts.isTypeAliasDeclaration(n)||ts.isInterfaceDeclaration(n)||ts.isEnumDeclaration(n)){
   const name=text(n.name)||'default';owner=owner.concat(name);
   record.data.push({name,kind:ts.SyntaxKind[n.kind],line:line(n)});
  }
  if(ts.isFunctionLike(n)){
   const parent=n.parent;
   const name=ts.isConstructorDeclaration(n)?'constructor':text(n.name)||
     ((ts.isVariableDeclaration(parent)||ts.isPropertyAssignment(parent)||ts.isPropertyDeclaration(parent))&&text(parent.name))||
     (ts.isCallExpression(parent)&&ts.isVariableDeclaration(parent.parent)&&text(parent.parent.name)+' [callback]')||null;
   if(name){
    const item={owner:owner.join('.'),name,kind:ts.SyntaxKind[n.kind],line:line(n),
      args:n.parameters.map(a=>({name:text(a.name),type:text(a.type)||'inferred',optional:!!(a.questionToken||a.initializer)})),
      output:text(n.type)||'inferred',async:!!n.modifiers?.some(m=>m.kind===ts.SyntaxKind.AsyncKeyword),hasBody:!!n.body};
    if(tagged||focus.test(name)||focus.test(n.getText(sf)))record.functions.push(item);
    owner=owner.concat(name);
   }
  }
  ts.forEachChild(n,c=>walk(c,owner));
 }
 walk(sf,[]);
 if(tagged)out.enterprise.push(record);else if(record.rlsCandidate)out.references.push(record);
}
process.stdout.write(JSON.stringify(out,null,2)+'\n');
