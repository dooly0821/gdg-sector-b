import assert from 'node:assert/strict';
import {renderPosition,shiftPrevious,mouseDelta,mouseLookDelta,newLookGuard,guardedLookDelta,blockGameplayShortcut,frameBudget} from '../dist/frame-pacing.js';
import {move} from '../dist/movement.js';
const flat=()=>0;
for(const hz of [60,120]){
 const tick=1/hz,s={x:0,y:0,z:10,yaw:0,vx:0,vy:0,vz:-7,bodyHeight:1.7,grounded:true,elapsed:0,steps:0,carried:-1};let accum=0,prev=null,first=true,render=null,maxDelta=0;
 for(let i=0;i<180;i++){const raw=[1/144,1/60,1/90,1/120][i%4],b=frameBudget(raw,accum,tick);for(let j=0;j<b.steps;j++){prev=[s.x,s.y,s.z];move(s,new Set(),[],tick,first,flat);first=false;}accum=b.remainder;const p=renderPosition(s,prev,accum/tick);if(render)maxDelta=Math.max(maxDelta,Math.hypot(...p.map((v,k)=>v-render[k])));render=p;assert(!s.vault);}
 assert(maxDelta<.25,'interpolated motion at '+hz);
 assert(frameBudget(5,0,tick).steps<=8);if(hz===60){assert.equal(frameBudget(.10,0,tick).steps,6);assert.equal(frameBudget(.08,0,tick).steps,4);}
}
assert.deepEqual(renderPosition({x:5,y:1,z:0},[0,0,0],.5),[5,1,0]);
assert.deepEqual(shiftPrevious([1,2,3],[4,5,6],[5,5,5]),[2,2,2]);
assert(Math.abs(mouseDelta(10,1)-.021)<1e-12);assert(Math.abs(mouseDelta(1200,2))<=.6);assert.equal(mouseDelta(NaN,1),0);
assert.deepEqual(mouseLookDelta(10,-10,1,100,99),[mouseDelta(10,1),mouseDelta(-10,1)]);
assert.deepEqual(mouseLookDelta(1200,2,1,100,99),[0,0]);
assert.deepEqual(mouseLookDelta(400,2,1,300,100),[0,0]);
assert.deepEqual(mouseLookDelta(400,2,1,100,99),[.6,mouseDelta(2,1)]);
assert.deepEqual(mouseLookDelta(10,-10,1,300,100),[mouseDelta(10,1),mouseDelta(-10,1)]);
assert.deepEqual(mouseLookDelta(NaN,2,1,100,99),[0,0]);
assert(blockGameplayShortcut({code:'KeyW',ctrlKey:true}));assert(blockGameplayShortcut({code:'Tab'}));assert(!blockGameplayShortcut({code:'Space'}));assert(!blockGameplayShortcut({code:'KeyC'}));
console.log('PASS: fixed-step interpolation at 60/120 Hz, bounded catch-up, mouse spike and shortcut guards');

// 1000 Hz normal mouse stream is not throttled; stale bursts are discarded.
{const g=newLookGuard();let total=0;for(let i=1;i<=1000;i++){const d=guardedLookDelta(g,2,-1,1,i,i,i);assert.deepEqual(d,[.0042,-.0021]);total+=d[0];}assert(Math.abs(total-4.2)<1e-9);assert.equal(g.dropped,0);}
{const g=newLookGuard();let total=0;for(let i=0;i<12;i++)total+=guardedLookDelta(g,400,0,1,100,100,100)[0];assert(total<=.90&&g.dropped===11);assert.deepEqual(guardedLookDelta(g,10,0,1,220,100,220),[0,0]);assert.deepEqual(guardedLookDelta(g,10,0,1,400,400,220),[0,0]);assert.deepEqual(guardedLookDelta(g,10,0,1,401,401,401),[mouseDelta(10,1),0]);assert.deepEqual(guardedLookDelta(g,10,0,1,402,400,402),[0,0]);}
console.log('PASS: high-rate normal input, aggregate burst bound, stale input, frame stall and timestamp reorder');

// Sector X release regressions run in the existing co-op CI job.
await import('./check-sector-x-viewmodel.mjs');
await import('./check-sector-x-movement-sync.mjs');
await import('./check-sector-x-loss-recovery.mjs');
await import('./check-sector-x-coop.mjs');
await import('./check-sector-x-handoff.mjs');

await import('./check-contact-ray.mjs');

await import('./check-hot-loop-parity.mjs');

await import('./check-climb-footing.mjs');
await import('./check-sector-x-ground-combo.mjs');

await import('./check-coop-rapid-tool-switch.mjs');
await import('./check-contact-motion.mjs');

await import('./check-expert-rail-replay.mjs');

await import('./check-sector-x-warning-ack.mjs');
await import('./check-sector-x-expert-input.mjs');

await import('./check-navigation-query-parity.mjs');

await import('./check-coop-first-motion.mjs');
