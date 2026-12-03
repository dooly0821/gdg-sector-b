// Parse server-reachable static ESM imports before packaging. Version query
// strings are useful at browser-only entrypoints, but Vercel NFT can drop
// these files when a shared import is reachable from a function.
import {readdir,readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {SourceTextModule} from 'node:vm';
const root=path.resolve(process.argv[2]??'.');
const relative=p=>path.relative(root,p).split(path.sep).join('/');
const js=p=>/\.(?:m?js|cjs)$/.test(p);
async function entries(dir){
 const out=[];
 for(const item of await readdir(dir,{withFileTypes:true})){
  const p=path.join(dir,item.name);
  if(item.isDirectory())out.push(...await entries(p));
  else if(item.isFile()&&js(p))out.push(p);
 }
 return out;
}
const seen=new Set(), failures=[];
const queue=await entries(path.join(root,'api'));
if(!queue.length)throw Error('No JavaScript Vercel API entries');
while(queue.length){
 const file=queue.pop();
 if(seen.has(file))continue;
 seen.add(file);
 const mod=new SourceTextModule(await readFile(file,'utf8'),{identifier:relative(file)});
 const specs=mod.moduleRequests?.map(r=>r.specifier)??mod.dependencySpecifiers;
 if(!Array.isArray(specs))throw Error('Static ESM import parser unavailable');
 for(const spec of specs){
  if(!spec.startsWith('./')&&!spec.startsWith('../'))continue;
  if(/[?#]/.test(spec)){
   failures.push(relative(file)+' imports '+spec+' (cache-busting query/fragment in server graph)');
   continue;
  }
  const dep=path.resolve(path.dirname(file),spec), rel=relative(dep);
  if(rel.startsWith('../')||path.isAbsolute(rel)||!(await stat(dep).catch(()=>null))?.isFile()){
   failures.push(relative(file)+' imports missing/out-of-tree '+spec);
   continue;
  }
  if(js(dep))queue.push(dep);
 }
}
if(failures.length){
 console.error('VERCEL API IMPORT CHECK FAILED\n'+failures.map(x=>'  '+x).join('\n'));
 process.exitCode=1;
}else console.log('PASS cache-safe static Vercel imports across '+seen.size+' modules');
