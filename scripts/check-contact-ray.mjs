import assert from 'node:assert/strict';
import {createScene} from '../dist/mission.js';
import {traceBox} from '../dist/contact.js';

// Release reference: same axis order, thresholds and early outs as the old hot loop.
function reference(a,b,box,pad=0){
 let enter=0,leave=1;
 for(const [i,lo,hi] of [[0,0,2],[1,4,5],[2,1,3]]){
  const delta=b[i]-a[i],min=box[lo]-pad,max=box[hi]+pad;
  if(Math.abs(delta)<1e-8){if(a[i]<min||a[i]>max)return Infinity;continue;}
  const t=(min-a[i])/delta,u=(max-a[i])/delta;
  enter=Math.max(enter,Math.min(t,u));leave=Math.min(leave,Math.max(t,u));
  if(enter>leave)return Infinity;
 }
 return enter;
}
let seed=0x32412398;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const cases=[],cube=[0,0,1,1,0,1];
for(const a of [[0,0,0],[-1,.5,.5],[.5,.5,.5],[1,1,1],[0,-1,1],[3,3,3]])
 for(const b of [a,[a[0]+1e-9,a[1],a[2]],[.5,.5,.5],[10,10,10],[-2,-2,-2]])
  for(const pad of [0,.015,.12])cases.push([a,b,cube,pad]);
for(const level of ['normal','hell']){
 const [{blocks}]=createScene(level,4);
 for(let i=0;i<15000;i++){
  const box=blocks[Math.floor(random()*blocks.length)],center=[(box[0]+box[2])/2,(box[4]+box[5])/2,(box[1]+box[3])/2];
  const a=center.map(v=>v+(random()-.5)*6),b=center.map((v,k)=>i%11===0?a[k]:v+(random()-.5)*(i%3===0?1:6));
  cases.push([a,b,box,[0,.015,.12][i%3]]);
 }
}
for(const [i,args] of cases.entries())assert(Object.is(traceBox(...args),reference(...args)), 'hit fraction differs for case '+i);
console.log('PASS exact contact ray parity across '+cases.length+' cases');
if(process.env.CONTACT_BENCH==='1'){
 function sample(fn){
  let checksum=0;const start=performance.now();
  for(let i=0;i<24;i++)for(const args of cases){const v=fn(...args);if(Number.isFinite(v))checksum+=v;}
  return {ms:performance.now()-start,checksum};
 }
 sample(reference);sample(traceBox);
 const baseline=[],candidate=[];
 for(let i=0;i<4;i++){
  const a=[sample(reference),sample(traceBox),sample(traceBox),sample(reference)];
  assert(a.every(x=>Object.is(x.checksum,a[0].checksum)));
  baseline.push(a[0].ms,a[3].ms);candidate.push(a[1].ms,a[2].ms);
 }
 const median=v=>v.sort((a,b)=>a-b).slice(3,5).reduce((a,b)=>a+b,0)/2;
 console.log('CONTACT_BENCH '+JSON.stringify({raysPerSample:cases.length*24,baselineMs:median(baseline),candidateMs:median(candidate),baseline,candidate}));
}
