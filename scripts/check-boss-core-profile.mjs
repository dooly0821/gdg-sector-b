// CPU attribution only: accelerated local fixtures, not runtime/network latency.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {Session} from 'node:inspector';
import {promisify} from 'node:util';
import {createXRoom,operateXRoom,serializeXRoom} from '../server/sector-x-room.js';
import {encodeXMotion} from '../dist/sector-x-motion.js';
const now0=100000, {room:r,player:host}=createXRoom('AABB1122',now0,'QA Host',211);
for(let i=1;i<4;i++)operateXRoom(r,{op:'join',nickname:'QA Bot '+i},now0);
operateXRoom(r,{op:'start',token:host.token},now0,true);
const peers=Object.values(r.players);for(const p of peers)operateXRoom(r,{op:'ready',token:p.token},now0);
r.delivered=20;
let frame=0, form=0, phase2=0, active=0, warnings=0;
const pending=peers.map(()=>[]),seq=peers.map(()=>0);
function simulation(count,track=false){
 for(let j=0;j<count;j++){
  frame++;const now=now0+frame*1000/60;
  for(let i=0;i<4;i++){const p=peers[i],a=(Math.floor(frame/140)+i/4)*.45,yaw=Math.atan2(Math.sin(a),Math.cos(a)),held=new Set(['KeyW',...(frame%44<20?['ShiftLeft']:[]),...(frame%160<18?['KeyD']:[])]);
   pending[i].push(encodeXMotion(++seq[i],held,yaw,0,frame%53===2,0));
   if(frame%6===i){const v=operateXRoom(r,{op:'sync',token:p.token,seq:p.seq+1,frames:pending[i].splice(0)},now);serializeXRoom(r);if(track){form=v.snapshot.bossPose?.form??0;if(form===2)phase2++;if(v.snapshot.attack?.stage==='warn')warnings++;if(v.snapshot.phase==='playing')active++;}}
  }
 }
}
simulation(450);r.delivered=55;simulation(700);
const ins=new Session();ins.connect();const post=promisify(ins.post.bind(ins));
await post('Profiler.enable');await post('Profiler.setSamplingInterval',{interval:200});await post('Profiler.start');
const from=performance.now();simulation(1800,true);const elapsedMs=performance.now()-from;
const {profile}=await post('Profiler.stop');ins.disconnect();
const index=new Map(profile.nodes.map(n=>[n.id,n.callFrame])),bucket=new Map();
for(const [i,id] of profile.samples.entries()){const f=index.get(id),name=f.functionName||'(anonymous)',file=f.url.split('/').at(-1),k=name+' @ '+file;bucket.set(k,(bucket.get(k)??0)+(profile.timeDeltas[i]??0));}
console.log(JSON.stringify({kind:'accelerated_local_cpu_samples',elapsedMs,form,phase2,active,warnings,simulationFrames:1800,selfMs:[...bucket].sort((a,b)=>b[1]-a[1]).slice(0,24).map(([k,v])=>[k,Math.round(v/1000)])}));
assert.equal(form,2);assert(phase2>=1200&&active===phase2&&warnings>0,'must profile a playing awakened room');
