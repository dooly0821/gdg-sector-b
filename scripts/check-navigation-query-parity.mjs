import assert from 'node:assert/strict';
import {createScene,parcelBlocks,newShift} from '../dist/mission.js';
import {indexBlocks,queryBlocks} from '../dist/haunt-navigation.js';
import {worldBounds} from '../dist/movement.js';

function reference(index,x1,z1,x2,z2){
 const set=new Set();for(let x=Math.floor(x1/4);x<=Math.floor(x2/4);x++)for(let z=Math.floor(z1/4);z<=Math.floor(z2/4);z++)for(const b of index.get(x+','+z)??[])if(b[2]>=x1&&b[0]<=x2&&b[3]>=z1&&b[1]<=z2)set.add(b);
 return [...set];
}
let seed=0x5f19ca24;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const samples=[];
for(const level of ['normal','hell']){
 const [w]=createScene(level,4);
 const base=indexBlocks(w.blocks.concat(worldBounds));
 // Retain both static order and extra cargo order. Repeated block references
 // must deduplicate even when they are present twice in the same bucket.
 const cargo=parcelBlocks(newShift(random,level)),duplicate=w.blocks[8];
 const index=indexBlocks([...cargo,duplicate,duplicate],base);
 for(let i=0;i<12500;i++){
  const x=random()*63-45,z=random()*129-23,r=[.28,.4,.58,3,10][i%5];
  samples.push([i%3?index:base,x-r,z-r,x+r,z+r]);
 }
 for(let x=-44;x<=16;x+=4)for(let z=-24;z<=104;z+=4){
  samples.push([index,x,z,x,z],[index,x-.28,z-.28,x+.28,z+.28]);
 }
}
const a=[.1,.1,.5,.5,0,1],b=[.1,.1,.5,.5,0,1],handmade=new Map([['0,0',[a,b,a,b]]]);
samples.push([handmade,.1,.1,.5,.5]);
for(const [i,q] of samples.entries()){
 const old=reference(...q),next=queryBlocks(...q);
 assert(old.length===next.length&&old.every((b,k)=>next[k]===b),'geometry identity/order differs for query '+i);
}
console.log('PASS exact identity and ordering for '+samples.length+' creature navigation checks');
if(process.env.NAV_BENCH==='1'){
 function sample(fn){
  const start=performance.now();let checksum=0;for(let n=0;n<9;n++)for(const q of samples)checksum+=fn(...q).length;
  return {ms:performance.now()-start,checksum};
 }
 sample(reference);sample(queryBlocks);
 const before=[],after=[];
 for(let i=0;i<4;i++){
  const a=[sample(reference),sample(queryBlocks),sample(queryBlocks),sample(reference)];
  assert(a.every(x=>x.checksum===a[0].checksum));before.push(a[0].ms,a[3].ms);after.push(a[1].ms,a[2].ms);
 }
 const median=v=>v.slice().sort((a,b)=>a-b).slice(3,5).reduce((s,x)=>s+x,0)/2;
 console.log('NAV_AB '+JSON.stringify({queries:9*samples.length,old:median(before),new:median(after),before,after}));
}
