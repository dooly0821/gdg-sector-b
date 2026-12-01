import assert from 'node:assert/strict';
import {createRoom,operateRoom,snapshot} from '../server/room-core.js';
import {createScene,step} from '../dist/mission.js';
import {CoopClient,applyCoopSnapshot} from '../dist/multiplayer.js';
import {MAX_PENDING_MOTION,MAX_MOTION_BATCH,MOTION_VERSION} from '../dist/motion-input.js';
import {discardStaleLook} from '../dist/frame-pacing.js';
for(const count of [2,3,4])for(const level of ['easy','normal','hard','hell']){
 let now=100000;const {room,player}=createRoom('JIT234',now,'QA0',3),tokens=[player.token];
 for(let i=1;i<count;i++)tokens.push(operateRoom(room,{op:'join',nickname:'QA'+i,layoutRevision:3},now).token);
 operateRoom(room,{op:'start',token:tokens[0],level},now);for(const token of tokens)operateRoom(room,{op:'ready',token},now);
 room.shared.hauntDirector.delay=1e6;room.shared.haunt=[];const [w]=createScene(level,3);
 const players=Object.values(room.players),locals=[],clients=[];
 for(const [i,p] of players.entries()){const c=new CoopClient();c.enableMotion=true;const snap=snapshot(room,p);c.accept({snapshot:snap});const s={...p.state};applyCoopSnapshot(s,snap,true);locals.push(s);clients.push(c);}
 let maxPending=0,maxError=0,maxMove=0,seq=0,acks=0;const frames=720;
 // Independent delayed packet schedules. 1.6s and 1.8s gaps plus a
 // subsequent normal packet must drain the queue without dropping input.
 const schedule=[15,30,45,141,156,171,279,294,309,324,339,354,369,384,399,414,429,444,459,474,489,504,519,534,549,564,579,594,609,624,639,654,669,684,699,714,720];
 for(let f=1;f<=frames;f++){
  now=100000+f*1000/60;
  for(let i=0;i<count;i++){const s=locals[i],c=clients[i],keys=new Set(f%240<120?['KeyW']:['KeyS']),before=[s.x,s.y,s.z];s.yaw=(i*.8+Math.floor(f/120)*.2);s.pitch=.1;assert(c.canRecordMotion(),'prediction buffer exhausted');step(s,keys,w.blocks,1/60);c.recordMotion(s,keys,false,false,now);maxPending=Math.max(maxPending,c.motionFrames.length);maxMove=Math.max(maxMove,Math.hypot(s.x-before[0],s.y-before[1],s.z-before[2]));}
  if(!schedule.includes(f))continue;
  for(let i=0;i<count;i++){
   const c=clients[i],s=locals[i],p=players[i],body={op:'sync',token:tokens[i],inputSeq:++seq,input:{keys:[],yaw:s.yaw,pitch:s.pitch},motion:{version:MOTION_VERSION,epoch:c.motionEpoch,frames:c.motionFrames.slice(0,MAX_MOTION_BATCH).map(a=>a.frame)},commands:[]};
   assert(JSON.stringify(body).length<12000);
   const r=operateRoom(room,body,now);r.snapshot.netReceived=now+200;r.snapshot.netSample=now;r.snapshot.netRtt=400;c.accept(r);
   const look=[s.yaw,s.pitch],pos=[s.x,s.y,s.z];applyCoopSnapshot(s,c.snapshot);assert.deepEqual([s.yaw,s.pitch],look);assert.deepEqual([s.x,s.y,s.z],pos);acks++;
   if(r.snapshot.motionAck===f)maxError=Math.max(maxError,Math.hypot(r.snapshot.self.x-s.x,r.snapshot.self.y-s.y,r.snapshot.self.z-s.z));
  }
 }
 assert(clients.every(c=>c.motionFrames.length===0),'backlog did not drain');assert(maxError<.001,'motion disagreement');assert(maxMove<.27);
 // Delayed/reordered packet cannot rewind the accepted motion sequence.
 const c=clients[0],s=locals[0],prior=c.snapshot;const late={...prior,motionAck:prior.motionAck-1};c.accept({snapshot:late});assert.equal(c.snapshot,prior);
 // Authoritative revive relocates the worker, but never overwrites camera yaw.
 s.failed=true;s.yaw=2.4;s.pitch=.7;const revived={...prior,self:{...prior.self,failed:false,yaw:-1,pitch:-.6}};applyCoopSnapshot(s,revived);assert.equal(s.yaw,2.4);assert.equal(s.pitch,.7);
 console.log('JITTER_MATRIX '+JSON.stringify({count,level,maxPending,maxError,maxMove,acks,buffer:MAX_PENDING_MOTION,batch:MAX_MOTION_BATCH}));
}
assert(discardStaleLook(1500,1300,1200));assert(!discardStaleLook(1500,1499,1200));assert(!discardStaleLook(1500,1300,1490));console.log('PASS delayed pointer guard');
