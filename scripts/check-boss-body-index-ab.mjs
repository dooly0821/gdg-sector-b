import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {buildXBodyIndex,queryXBody} from '../dist/sector-x-body-index.js';
import {BOSS_CELLS} from '../dist/sector-x-boss-cells.js';
import {awakenBoss,newBossMotion,updateBossMotion,updateAwakenedMotion} from '../dist/sector-x-boss.js';
const baseline=process.env.QA_BODY_BASELINE;assert.ok(baseline,'provide exact baseline source');
const old=await import(pathToFileURL(baseline));
const byForm=[[],[]];
const enemies=(i)=>Array.from({length:4},(_,j)=>({id:String(j),x:-14+Math.sin(i*.09+j)*16,y:j%3*4.5,z:63+Math.cos(i*.11+j)*16}));
for(const form of [1,2]){
 const m=newBossMotion();awakenBoss(m);
 for(let i=0;i<420;i++){
  if(form===1)updateBossMotion(m,1/60,enemies(i),20,null);
  else updateAwakenedMotion(m,1/60,enemies(i),55,null);
  if(i>=330&&i%2===0)byForm[form-1].push({root:m.root,contactBones:m.contactBones,bones:m.bones});
 }
}
const locations=Array.from({length:117},(_,i)=>({x:-30+i%13*2.5,y:[0,4.5,9][i%3],z:45+Math.floor(i/13)*4.5,bodyHeight:i%2?1.0:1.7}));
let probes=0;
for(const [i,poses] of byForm.entries())for(const m of poses){
 const a=old.buildXBodyIndex(BOSS_CELLS[i],m),b=buildXBodyIndex(BOSS_CELLS[i],m);
 for(const p of locations){assert.deepEqual(queryXBody(b,p),old.queryXBody(a,p));probes++;}
}
function bench(build,query,form){
 let candidates=0;const at=performance.now(),poses=byForm[form];
 for(let i=0;i<540;i++){const ix=build(BOSS_CELLS[form],poses[i%poses.length]);for(let j=0;j<4;j++)candidates+=query(ix,locations[(i*5+j)%locations.length]).length;}
 return {ms:performance.now()-at,candidates};
}
const median=a=>a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)];
for(const form of [0,1]){
 const base=[],packed=[];
 bench(old.buildXBodyIndex,old.queryXBody,form);bench(buildXBodyIndex,queryXBody,form);
 for(let j=0;j<6;j++){
  let a,b;
  if(j%2){a=bench(old.buildXBodyIndex,old.queryXBody,form);b=bench(buildXBodyIndex,queryXBody,form);}
  else{b=bench(buildXBodyIndex,queryXBody,form);a=bench(old.buildXBodyIndex,old.queryXBody,form);}
  assert.equal(a.candidates,b.candidates);base.push(a.ms);packed.push(b.ms);
 }
 console.log(JSON.stringify({type:'packed_body_index_ab',form:form+1,probes,posesPerRound:540,queriesPerPose:4,baseMs:base.map(Math.round),packedMs:packed.map(Math.round),medianBase:Math.round(median(base)),medianPacked:Math.round(median(packed)),percentSaved:Math.round((1-median(packed)/median(base))*100)}));
}
