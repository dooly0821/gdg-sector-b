import assert from 'node:assert/strict';
import {createScene,newShift,randomCargo,parcelBlocks,parcelPositions,step,handlingTarget} from '../dist/mission.js';
import {createScene as oldScene,parcelBlocks as oldBlocks,step as oldStep} from '../dist/mission-baseline.mjs';
import {cargoQuota} from '../dist/difficulty.js';
import {nearbyBlocks} from '../dist/contact.js';
const levels=['easy','normal','hard','hell'],keys=new Set(['KeyW','ShiftLeft']);
let seed=42;const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const expected=s=>parcelPositions(s).map(([x,y,z])=>[x-.275,z-.2255,x+.275,z+.2255,y,y+.55*.88,'climb']);
const check=s=>assert.deepEqual(parcelBlocks(s),expected(s));
const results=[];
for(const level of levels){
 const [world]=createScene(level),[oldWorld]=oldScene(level);
 for(const players of [1,2,3,4]){
  const s=newShift(rng,level);s.cargo=randomCargo(rng,cargoQuota(players),level);s.states=s.cargo.map(()=> 'AVAILABLE');s.deliveryOrder=[];s.deliveryBays={};s.parked={};
  check(s);s.states[0]='DELIVERED';s.deliveryOrder.push(0);s.deliveryBays[0]=0;check(s);s.deliveryBays[0]=1;const bad=oldBlocks(s);check(s);s.deliveryBays[0]=2;assert.deepEqual(oldBlocks(s),bad);check(s);s.states[1]='AVAILABLE';s.parked[1]=[1.5,.1,16];check(s);s.parked[1][0]=2.2;check(s);delete s.parked[1];check(s);
  const p=structuredClone(s),q=structuredClone(s);let oldMs=0,newMs=0;for(let n=0;n<3;n++){let start=performance.now();for(let i=0;i<40000;i++)oldBlocks(p);oldMs+=performance.now()-start;start=performance.now();for(let i=0;i<40000;i++)parcelBlocks(q);newMs+=performance.now()-start;}
  let maxDelta=0,oldPhysics=0,newPhysics=0;for(let f=0;f<3600;f++){p.yaw=q.yaw=(Math.floor(f/90)%8)*Math.PI/4;let t=performance.now();oldStep(p,keys,oldWorld.blocks,1/60,f%180===0);oldPhysics+=performance.now()-t;t=performance.now();step(q,keys,world.blocks,1/60,f%180===0);newPhysics+=performance.now()-t;maxDelta=Math.max(maxDelta,Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z));}
  assert(maxDelta<.000001,'physics equivalence');const result={level,players,cargo:s.states.length,cacheBeforeMs:oldMs,cacheAfterMs:newMs,physicsBeforeMs:oldPhysics,physicsAfterMs:newPhysics,maxDelta};results.push(result);console.log('FRAME_CPU_MATRIX '+JSON.stringify(result));
 }
}
console.log('FRAME_CPU_SUMMARY '+JSON.stringify({cases:results.length,cacheBefore:results.reduce((n,x)=>n+x.cacheBeforeMs,0),cacheAfter:results.reduce((n,x)=>n+x.cacheAfterMs,0),physicsBefore:results.reduce((n,x)=>n+x.physicsBeforeMs,0),physicsAfter:results.reduce((n,x)=>n+x.physicsAfterMs,0)}));
