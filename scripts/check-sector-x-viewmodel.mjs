import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {sectorXViewmodel} from '../dist/sector-x-viewmodel.js';
import {fpPlan} from '../dist/fp-models.js';
const models=new Map(['empty','boxcarry','flashlight','boxflashlight'].map(n=>[n,true]));
const state={vx:3,vz:4};
for(const carrying of [null,1,0])for(const flashlight of [false,true]){
 const v=sectorXViewmodel(state,{carrying,flashlight,models,clock:1});
 assert.equal(v.pose.spectating,false);assert.equal(v.localCargo,false);
 assert.equal(fpPlan(v.pose,true).name,carrying===null?(flashlight?'flashlight':'empty'):(flashlight?'boxflashlight':'boxcarry'));
 assert.equal(v.pose.fp.speed,5);
}
for(const extra of [{hp:0},{hidden:true},{finished:true}]){
 const v=sectorXViewmodel(state,{carrying:1,flashlight:true,models,...extra});
 assert.equal(v.pose.spectating,true);assert.equal(v.pose.fp,null);assert.equal(v.pose.flashlight,0);assert.equal(v.localCargo,false);
}
const fallback=sectorXViewmodel(state,{carrying:1,flashlight:true,models:new Map()});
assert.equal(fallback.localCargo,true);assert.equal(fallback.pose.fp,null);
const partial=sectorXViewmodel(state,{carrying:1,flashlight:true,models:new Map([['boxcarry',true]])});
assert.equal(fpPlan(partial.pose,true).name,'boxcarry');assert.equal(partial.localCargo,false);
for(const name of ['sector-x.html','sector-x-coop.html']){
 const html=readFileSync(new URL('../dist/'+name,import.meta.url),'utf8');
 const source=html.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1];
 assert(source);assert(source.includes('...vm.pose'));assert(source.includes('cargoLayers(vm.localCargo)'));assert(!source.includes('spectating:true,actors:'));
 const checked=spawnSync(process.execPath,['--input-type=module','--check'],{input:source,encoding:'utf8'});
 assert.equal(checked.status,0,checked.stderr);
}
console.log('PASS Sector X first-person state selection, dead/hidden suppression, cargo fallback, HTML module syntax');

const {loadingProgress}=await import('../dist/sector-x-loading.js');
assert.equal(loadingProgress(0,83.16),83);assert.equal(loadingProgress(85,20),85);assert.equal(loadingProgress(93,NaN),93);assert.equal(loadingProgress(99,150),100);
for(const name of ['sector-x.html','sector-x-coop.html']){
 const html=readFileSync(new URL('../dist/'+name,import.meta.url),'utf8');
 assert(html.includes('body class="xBoot"'));assert(html.includes('id="xLoadingProgress"'));assert(html.includes('boss-loading.webp'));assert(html.includes('beginIntro();loading.finish()'));assert(html.includes('loading.fail('));assert(html.includes('loading.update(p*84,label)'));
}
console.log('PASS Sector X shared loading UI: monotonic real stages, bootstrap visibility, failure path, intro handoff');
