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

const {cargoWaypoints}=await import('../dist/sector-x-cargo-nav.js');
const stock=[{id:1,x:0,y:0,z:-3,ready:0},{id:2,x:4,y:9,z:0,ready:0},{id:3,x:0,y:0,z:1,ready:8}];
const player={x:0,y:0,z:0,yaw:0};
const way=cargoWaypoints(player,stock,2);
assert.deepEqual(way.map(p=>p.id),[1,2,3]);assert.equal(way[0].distance,3);assert.equal(way[0].angle,0);assert.equal(way[1].floor,3);assert.equal(way[1].distance,Math.hypot(4,9));assert.equal(way[2].available,false);assert.equal(way[2].wait,6);
assert.equal(cargoWaypoints(player,stock,8)[0].id,3);
assert.equal(stock[2].ready,8);assert.equal(cargoWaypoints({ ...player,yaw:Math.PI/2},stock,2)[0].angle,-Math.PI/2);
for(const name of ['sector-x.html','sector-x-coop.html']){
 const html=readFileSync(new URL('../dist/'+name,import.meta.url),'utf8');
 assert(html.includes('id="xCargoGuide"'));assert(html.includes('drawCargoMarkers(g,waypoints,f+1,tx,tz)'));assert(html.includes('cargoWaypoints(s,cargoStock,'+(name.includes('coop')?'networkElapsed':'s.elapsed')+')'));
}
console.log('PASS Sector X cargo navigation: three floors, distance, direction, respawn and authoritative clock');

const {createXCargoStock,cargoSpawnPools,respawnXCargo}=await import('../dist/sector-x-cargo-spawn.js');
const {createSectorX}=await import('../dist/sector-x-map.js');
const {buildAttack,attackHit,attackDamage,floorWarning}=await import('../dist/sector-x-encounter.js');
const xworld=createSectorX(),pools=cargoSpawnPools(xworld.blocks),cargo=createXCargoStock(xworld.blocks,42);
assert.equal(cargo.length,9);assert.deepEqual([0,4.5,9].map(y=>cargo.filter(c=>c.y===y).length),[3,3,3]);
assert(pools.every(p=>p.length>=6));const old={...cargo[0]};respawnXCargo(cargo,cargo[0],5,xworld.blocks,42);assert.equal(cargo[0].ready,15);assert(Math.hypot(cargo[0].x-old.x,cargo[0].z-old.z)>=5);
for(const phase of [0,1,2,3]){const a=buildAttack({x:-14,y:0,z:95},phase,1,0,false,42,null,true);assert.equal(a.zones.length,3);assert(a.zones.every(z=>z.id===6));for(const y of [0,4.5,9]){assert(attackHit(a,{x:0,y,z:70,grounded:false,covered:true},0,.2));assert(!attackHit(a,{x:0,y,z:70,hidden:true},0,.2));}assert.equal(attackDamage(6,phase),100);}
assert(attackHit({id:7,floor:0,x:0,z:70},{x:1,y:0,z:80},0,.1));assert(!attackHit({id:7,floor:0,x:0,z:70},{x:4,y:0,z:80},0,.1));
console.log('PASS Sector X hardcore: three-floor hiding-only purge, cross strike, 9 random cargo, respawn',pools.map(p=>p.length));
