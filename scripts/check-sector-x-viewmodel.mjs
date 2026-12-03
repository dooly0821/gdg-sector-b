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

// Dedicated boss movement checks: no changes to Sector B movement or its geometry.
const {move:xMove,movementBlocks:xMovementBlocks,stairTop:xStairTop,PHYSICS:xPhysics}=await import('../dist/sector-x-movement.js');
const {X_FLIGHTS:xFlights}=await import('../dist/sector-x-map.js');
const baseFloor=[-43,25,15,101,-.24,0,'floor'];
const makeWalker=(x,y,z,bodyHeight=1.7)=>({x,y,z,yaw:0,pitch:0,vx:0,vy:0,vz:0,grounded:true,bodyHeight,elapsed:0,steps:0,carried:-1});
const run=(s,blocks,keys,n,dt=1/120)=>{for(let i=0;i<n;i++)xMove(s,keys,blocks,dt,false,()=>0);return s;};
const handrails=[baseFloor,[-35.055,55.12,-34.945,65,4.5,5.52,'rail'],[-35.055,45,-34.945,54.9,4.5,5.52,'rail']];
for(const hz of [60,120]){
 const s=makeWalker(-34.73,5.52,60);s.onRail=true;s.vz=-5;
 for(let i=0;i<Math.ceil(hz*1.35);i++){xMove(s,new Set(['KeyW','ShiftLeft']),handrails,1/hz,false,()=>0);assert(s.grounded&&s.onRail,'rail support lost at seam / '+hz);assert(Math.abs(s.y-5.52)<.001);}
 assert(s.z<55,'rail seam crossed');const speed=Math.hypot(s.vx,s.vz);xMove(s,new Set(['KeyW','KeyC','Space']),handrails,1/hz,true,()=>0);assert(s.vy>0&&!s.grounded&&Math.hypot(s.vx,s.vz)>=speed-.01,'rail bunnyhop preserves momentum');
}
for(const flight of xFlights.filter(f=>f.base===0)){
 const raw=xworld.blocks.filter(b=>b[8]?.id===flight.id),ramp=xMovementBlocks(raw)[0];assert.equal(ramp[6],'stair-ramp');
 const geom=[baseFloor,...raw],high=flight.start+(flight.end-flight.start)*.82,low=flight.start+(flight.end-flight.start)*.35;
 const standing=makeWalker(flight.x-2.5,0,high);run(standing,geom,new Set(['KeyD','ShiftLeft']),150);assert(standing.x>flight.x+2,'standing passage under high stair '+flight.id);
 const crouched=makeWalker(flight.x-2.5,0,low,1.06);run(crouched,geom,new Set(['KeyD','KeyC']),300);assert(crouched.x>flight.x+2,'crouch passage under low stair '+flight.id);
 const blocked=makeWalker(flight.x-2.5,0,low);run(blocked,geom,new Set(['KeyD']),150);assert(blocked.x<flight.x-flight.width/2,'standing body must not clip low stair '+flight.id);
 const below=makeWalker(flight.x,0,high);below.vy=8;below.grounded=false;let peak=0;for(let i=0;i<90;i++){xMove(below,new Set(),geom,1/120,false,()=>0);peak=Math.max(peak,below.y+below.bodyHeight);}assert(peak<xStairTop(ramp,flight.x,high)-.10,'jump must stop at underside '+flight.id);
}
console.log('PASS Sector X rail seam, 60/120 Hz bunnyhop, all four lower stair underpasses and ceiling safety');

const {cueBossAction,newStory}=await import('../dist/sector-x-story.js');
const {makeImpact}=await import('../dist/sector-x-encounter.js');
const narrative=newStory();assert(cueBossAction(narrative,1,{id:1,start:5,stage:'warn'},5,20));narrative.queue=[];assert(!cueBossAction(narrative,1,{id:1,start:5,stage:'warn'},6,20));assert(!cueBossAction(narrative,1,{id:2,start:10,stage:'warn'},10,20));assert(cueBossAction(narrative,1,{id:3,start:50,stage:'warn'},50,35));narrative.queue=[];assert(!cueBossAction(narrative,1,{id:3,start:100,stage:'warn'},100,35));
for(const phase of [0,1,2,3]){
 const a=buildAttack({x:-14,y:0,z:95},phase,0,0,false,42,null,true,true),prior=buildAttack({x:-14,y:0,z:95},phase,0,0,false,42,null,true,false);
 assert.equal(a.warn,prior.warn);assert(a.recover<prior.recover);for(const z of a.zones)assert.equal(makeImpact(z.id,phase,{x:0,z:70},z).damage,Math.min(100,Math.round(1.2*attackDamage(z.id,phase))));
}
for(const hz of [60,120]){
 const p=makeWalker(0,0,60);p.xDoubleJump=true;const dt=1/hz,ground=[baseFloor],k=new Set(['KeyW','ShiftLeft']);
 p.vz=-7;xMove(p,k,ground,dt,true,()=>0);assert(p.vy>0&&!p.grounded&&!p.airJumpUsed);
 for(let i=0;i<Math.round(hz*.30);i++)xMove(p,new Set(['KeyW','KeyC','Space']),ground,dt,false,()=>0);
 assert(!p.airJumpUsed,'held Space cannot consume aerial jump');
 xMove(p,k,ground,dt,true,()=>0);assert(p.airJumpUsed&&p.vy>5);
 const v=p.vy;xMove(p,k,ground,dt,true,()=>0);assert(p.vy<v,'third jump rejected');
 for(let i=0;i<hz*2;i++)xMove(p,new Set(),ground,dt,false,()=>0);
 assert(p.grounded&&!p.airJumpUsed,'landing recharges aerial jump');
}
console.log('PASS Sector X action-gated dialogue, 20% scheduled attack damage, recovery scaling and one airborne jump at 60/120Hz');

const {sectorXLookDelta}=await import('../dist/sector-x-look.js');
const {newLookGuard}=await import('../dist/frame-pacing.js');
const look=newLookGuard();assert.deepEqual(sectorXLookDelta(look,12,0,1,400,200,200),[0,0]);assert.notDeepEqual(sectorXLookDelta(look,12,0,1,400,399,200),[0,0]);assert.deepEqual(sectorXLookDelta(look,1200,0,1,401,400,200),[0,0]);
for(const hz of [60,120]){
 const dt=1/hz,k=new Set(['KeyW','ShiftLeft']),ground=[baseFloor],p=makeWalker(0,0,60);p.xDoubleJump=true;p.vz=-7;
 xMove(p,k,ground,dt,true,()=>0);for(let i=0;i<Math.round(hz*.20);i++)xMove(p,k,ground,dt,false,()=>0);
 p.yaw=Math.PI/2;xMove(p,k,ground,dt,true,()=>0);assert(p.airJumpUsed);assert(p.vx<-6.9&&Math.abs(p.vz)<1e-8,'double jump 90 degree forward turn');assert(Math.abs(Math.hypot(p.vx,p.vz)-7)<1e-8);
 p.yaw=-Math.PI/2;xMove(p,k,ground,dt,false,()=>0);assert(p.vx>6.9&&Math.abs(p.vz)<1e-8,'180 degree turn immediately after second jump');
 p.yaw=0;xMove(p,k,ground,dt,false,()=>0);xMove(p,new Set(['KeyW','KeyD']),ground,dt,false,()=>0);assert(p.vx>0&&p.vx<3&&p.vz<-6,'fine diagonal correction');
 xMove(p,new Set(['KeyW','KeyA']),ground,dt,false,()=>0);assert(p.vx<1e-8,'reverse lateral correction');assert(Math.abs(Math.hypot(p.vx,p.vz)-7)<1e-8);
 xMove(p,new Set(['KeyD']),ground,dt,false,()=>0);assert(p.vx>0&&p.vz<-6,'small strafe-only correction');
 const speed=Math.hypot(p.vx,p.vz);xMove(p,new Set(['KeyW','KeyA','KeyD']),ground,dt,false,()=>0);assert(Math.abs(p.vx)<1e-8&&Math.abs(Math.hypot(p.vx,p.vz)-speed)<1e-8,'opposing strafe cancels');
 const q=makeWalker(0,1,60);q.xDoubleJump=true;q.grounded=false;q.airViewYaw=0;q.yaw=Math.PI/2;q.vz=-10;
 xMove(q,new Set(['KeyA']),ground,dt,false,()=>0);assert(q.vx<-9&&Math.abs(Math.hypot(q.vx,q.vz)-10)<1e-8,'strafe and mouse turn conserve momentum');
}
console.log('PASS Sector X immediate 90/180 degree airborne turns, precision A/D, speed conservation and fresh mouse after stalls at 60/120Hz');
