import assert from 'node:assert/strict';
import {createRoom,operateRoom,serializeRoom,snapshot} from '../server/room-core.js';
import {createScene,step,handlingTarget,nextTarget,canUse,parcelBlocks} from '../dist/mission.js';
import {worldBounds,PHYSICS} from '../dist/movement.js';
import {indexBlocks,segmentFree} from '../dist/haunt-navigation.js';
import {lockerDoorBlocks} from '../dist/lockers.js';
import {CoopClient,applyCoopSnapshot,advanceCoopPrediction,coopRenderPosition} from '../dist/multiplayer.js';
import {MAX_MOTION_BATCH,MOTION_VERSION} from '../dist/motion-input.js';
import {warningList} from '../dist/threat-warning.js';
import {findReviveTarget} from '../dist/revive.js';
let seed=Number(process.env.QA_SEED??413);Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const count=+process.env.QA_PLAYERS,level=process.env.QA_LEVEL,dt=1/60,[w]=createScene(level,4),nav=indexBlocks(w.blocks.concat(worldBounds)),distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
let now=1e5,rounds=0,steps=0,maxShift=0,maxCorrection=0,correctionSum=0,cameraChanges=0,freezeFrames=0,requests=0,captures=0,revives=0,pickups=0,deliveries=0,signals=0,anomalies=0,spawns=0,pursuit=0,maxPending=0,maxBytes=0,staleCaptures=0,maxAckResidual=0,maxAckVertical=0,recoveryFrames=0,maxRebase=0,maxViewJump=0,maxActualViewJump=0,rebases=0,cargoWorldMiss=0;
const frameTrace=[],rebaseTrace=[],divergenceTrace=[],firstDivergence=new Set(),kinds=new Set(),drift=Array.from({length:count},()=>({burst:0,peakBurst:0,burstDistance:0,peakBurstDistance:0,ring:new Float64Array(60),sum:0,peak1s:0,peakReverse1s:0,reverseRing:new Float64Array(60),reverseSum:0,early:0,late:0,total:0}));
function setup(){const {room,player}=createRoom('MIX'+count,now,'QA0',4),players=[player];for(let i=1;i<count;i++){const j=operateRoom(room,{op:'join',nickname:'QA'+i,layoutRevision:4},now);players.push(Object.values(room.players).find(p=>p.token===j.token));}operateRoom(room,{op:'start',token:player.token,level},now);for(const p of players)operateRoom(room,{op:'ready',token:p.token},now);const bots=players.map(p=>{const s={...p.state},c=new CoopClient();c.enableMotion=true;const snap=JSON.parse(JSON.stringify(snapshot(room,p)));c.accept({snapshot:snap});applyCoopSnapshot(s,snap,true);return {p,s,c,keys:new Set(),pending:null,next:now,lastEvent:0,hold:0};});room.qaMotionTrace=(p,frame,before,after,world)=>{if(frameTrace.length>=40)return;const b=bots.find(v=>v.p===p),entry=b?.c.motionFrames.find(v=>v.frame[0]===frame.seq),prev=b?.c.motionFrames.find(v=>v.frame[0]===frame.seq-1)?.pose?.physics??(b?.c.snapshot?.motionAck===frame.seq-1?b.c.motionAckPose?.physics:null);if(!entry?.pose?.physics||!prev)return;const diff=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z),startDiff=diff(before,prev),endDiff=diff(after,entry.pose.physics);if(startDiff>.0001||endDiff<.0001)return;const w=entry.world??{};frameTrace.push({seconds:(now-1e5)/1000,round:rounds,worker:bots.indexOf(b),seq:frame.seq,startDiff,endDiff,keys:[...frame.keys],jump:frame.jump,slide:frame.slide,serverBefore:before,clientBefore:prev,serverAfter:after,clientAfter:entry.pose.physics,cargoDiff:world.states.flatMap((v,i)=>v!==w.states?.[i]?[{i,server:v,client:w.states?.[i]}]:[]),serverCarried:world.carried,clientCarried:w.carried,serverParked:world.parked,clientParked:JSON.stringify(w.parked),serverDelivery:world.deliveryOrder,clientDelivery:w.deliveryOrder,serverLocker:world.lockerRevision,clientLocker:w.lockerRevision});};return {room,bots,lastEvent:0,seen:new Set()};}
let ctx=setup();rounds++;
const started=performance.now();
for(let f=1;f<=43200;f++){
 now=1e5+f*1000/60;const {room,bots}=ctx;
 if(room.phase!=='playing'){for(const d of drift){d.burst=0;d.burstDistance=0;d.ring.fill(0);d.reverseRing.fill(0);d.sum=0;d.reverseSum=0;}ctx=setup();rounds++;continue;}
 for(const [i,b] of bots.entries()){
  const {s,c,p}=b;
  if(b.pending&&!b.pending.reply&&now>=b.pending.at){b.pending.reply=JSON.parse(JSON.stringify(operateRoom(room,JSON.parse(JSON.stringify(b.pending.body)),now)));requests++;}
  if(b.pending?.reply&&now>=b.pending.returnAt){
   const reply=b.pending.reply,snap=reply.snapshot,prevFail=!!s.failed,prevHidden=!!s.coopHidden,look=[s.yaw,s.pitch],pos=[s.x,s.y,s.z];snap.netReceived=now;snap.netSample=now-b.pending.rtt/2;snap.netRtt=b.pending.rtt;
   const ackFrame=c.motionFrames.find(v=>v.frame[0]===snap.motionAck),previousAck=c.snapshot?.motionAck??0,viewBefore=coopRenderPosition(s,pos,w.blocks,parcelBlocks(s).concat(lockerDoorBlocks(s)));
   c.accept(reply);applyCoopSnapshot(s,c.snapshot,false,w.blocks,c);
   if(!prevFail&&!s.failed&&prevHidden===!!s.coopHidden&&ackFrame?.qa&&snap.motionAck>previousAck&&(s.netAckResidual??0)>1){
    const band=Math.floor(s.netAckResidual),key=`${rounds}/${i}/${band}`;
    if(!firstDivergence.has(key)&&divergenceTrace.length<48){firstDivergence.add(key);divergenceTrace.push({seconds:f/60,round:rounds,worker:i,ack:snap.motionAck,backlog:c.motionFrames.length,rtt:b.pending.rtt,residual:s.netAckResidual,localAtAck:ackFrame.qa,serverAtAck:Object.fromEntries(['x','y','z','vx','vy','vz','grounded','carried','bodyHeight','onRail','slideTime'].map(k=>[k,snap.self[k]])),serverHand:!!snap.self.handAction,clientNow:[s.x,s.y,s.z],correction:s.netCorrection});}
   }
   if(!s.failed){maxAckResidual=Math.max(maxAckResidual,s.netAckResidual??0);maxAckVertical=Math.max(maxAckVertical,s.netAckVertical??0);}
   if(!prevFail&&!s.failed&&prevHidden===!!s.coopHidden){if(s.yaw!==look[0]||s.pitch!==look[1])cameraChanges++;maxRebase=Math.max(maxRebase,s.netRebaseDistance??0);maxViewJump=Math.max(maxViewJump,s.netViewJump??0);const viewAfter=coopRenderPosition(s,[s.x,s.y,s.z],w.blocks,parcelBlocks(s).concat(lockerDoorBlocks(s)));maxActualViewJump=Math.max(maxActualViewJump,Math.hypot(...viewAfter.map((v,k)=>v-viewBefore[k])));if(s.netRebaseDistance>1e-5)rebases++;if(s.netRebaseDistance>.25&&rebaseTrace.length<24)rebaseTrace.push({seconds:f/60,round:rounds,worker:i,ack:snap.motionAck,backlog:c.motionFrames.length,rtt:b.pending.rtt,ackResidual:s.netAckResidual,rebase:s.netRebaseDistance,clientAtAck:ackFrame?.pose?.physics,serverAtAck:snap.self.motionPhysics,previousWorld:ackFrame?.world?{carried:ackFrame.world.carried,states:ackFrame.world.states,lockerRevision:ackFrame.world.lockerRevision}:null,currentWorld:{carried:s.carried,states:s.states,lockerRevision:s.lockerRevision}});const displacement=Math.hypot(s.x-pos[0],s.y-pos[1],s.z-pos[2]);assert(Math.abs(displacement-(s.netRebaseDistance??0))<1e-7,'untracked snapshot displacement');}
   b.pending=null;b.next=now+30+i*3;
  }
  if(!s.failed){
   if(f%15===i*3){
    const blocks=w.blocks.concat(lockerDoorBlocks(s)),near=(s.haunt??[]).filter(a=>a.state!=='disappear').sort((a,b)=>distance(a,s)-distance(b,s))[0],down=findReviveTarget(s,c.snapshot.players,blocks,c.snapshot.you);
    const target=nextTarget(s),g=target?{x:target.pos[0],z:target.pos[2]}:null,threat=near&&distance(near,s)<9;
    const pitch=target?Math.atan2(target.pos[1]+.25-s.y-1.58,Math.max(.2,distance(g,s))):0;
    s.pitch=Math.max(-1.3,Math.min(1.3,pitch));
    if(down&&!threat){b.keys=new Set(['KeyE']);s.yaw=Math.atan2(s.x-down.x,s.z-down.z);}
    else if(s.handAction||b.hold>f){b.keys=new Set();}
    else {
     let best=-Infinity,angle=s.yaw;const body={r:.26,y:s.y,h:s.bodyHeight??1.7};
     for(let j=0;j<16;j++){const a=j*Math.PI/8,point={x:s.x-Math.sin(a)*1.1,z:s.z-Math.cos(a)*1.1};if(!segmentFree(nav,[s.x,s.z],[point.x,point.z],body,0))continue;let score=(threat?distance(point,near)*3:g?-distance(point,g)*2:0)+Math.cos(a-s.yaw)*.6+Math.sin(a+i+f/240)*.3;if(score>best){best=score;angle=a;}}
     s.yaw=Number.isFinite(best)?angle:s.yaw+.7;
     b.keys=new Set(['KeyW','ShiftLeft']);
     if(!threat&&g&&distance(g,s)<3){s.yaw=Math.atan2(s.x-g.x,s.z-g.z);const t=handlingTarget(s,blocks);if(t&&!t.drop&&canUse(s,t,blocks)&&!c.queue.length){c.queue.push({seq:++c.seq,type:'use',cargoIndex:t.dock?null:t.index,yaw:s.yaw,pitch:s.pitch,motionTick:c.motionSeq});b.hold=f+36;b.keys=new Set();} }
     if(f%180===i*3&&!s.flashlight&&!c.queue.length)c.queue.push({seq:++c.seq,type:'torch',motionTick:c.motionSeq});
     else if(s.flashlight&&threat&&f%60===i*3&&!c.queue.length)c.queue.push({seq:++c.seq,type:'signal',yaw:s.yaw,pitch:s.pitch,motionTick:c.motionSeq});
    }
   }
   if(c.canRecordMotion()){
    const pos=[s.x,s.z],jump=f%137===i*7,slide=f%241===i*11;if(slide)s.slideRequested=true;step(s,b.keys,w.blocks,dt,jump);c.recordMotion(s,b.keys,jump,slide,now);
    const frame=c.motionFrames.at(-1);if(frame)frame.qa={...Object.fromEntries(['x','y','z','vx','vy','vz','grounded','carried','bodyHeight','onRail','slideTime'].map(k=>[k,s[k]])),hand:!!s.handAction,keys:[...b.keys],jump,slide};
    const before=[s.x,s.z];advanceCoopPrediction(s,w.blocks,parcelBlocks(s).concat(lockerDoorBlocks(s)),dt,now);const nudged=Math.hypot(s.x-before[0],s.z-before[1]);const d=drift[i],k=f%60,speed=Math.hypot(s.vx??0,s.vz??0),reverse=speed>.5?Math.max(0,-((s.x-before[0])*(s.vx??0)+(s.z-before[1])*(s.vz??0))/speed):0;d.sum+=nudged-d.ring[k];d.ring[k]=nudged;d.peak1s=Math.max(d.peak1s,d.sum);d.reverseSum+=reverse-d.reverseRing[k];d.reverseRing[k]=reverse;d.peakReverse1s=Math.max(d.peakReverse1s,d.reverseSum);if(nudged>.001){d.burst++;d.burstDistance+=nudged;}else{d.burst=0;d.burstDistance=0;}d.peakBurst=Math.max(d.peakBurst,d.burst);d.peakBurstDistance=Math.max(d.peakBurstDistance,d.burstDistance);d.total+=nudged;if(f<=18000)d.early+=nudged;else if(f>25200)d.late+=nudged;maxCorrection=Math.max(maxCorrection,nudged);correctionSum+=nudged;maxShift=Math.max(maxShift,Math.hypot(s.x-pos[0],s.z-pos[1]));
   }else {freezeFrames++;drift[i].burst=0;drift[i].burstDistance=0;}
   maxPending=Math.max(maxPending,c.motionFrames.length);if(s.netRecoveryNeeded)recoveryFrames++;
  }
  if(s.failed){const d=drift[i];d.burst=0;d.burstDistance=0;d.ring.fill(0);d.reverseRing.fill(0);d.sum=0;d.reverseSum=0;}
  if(!b.pending&&now>=b.next){
   // Single in-flight request, normal jitter and recurring 1.2 s response spikes.
   const spike=f%3600>=1800&&f%3600<1840&&i===Math.floor(f/3600)%count;
   const rtt=spike?1200:100+Math.random()*160,delay=rtt*.5;
   b.pending={at:now+delay,returnAt:now+rtt,rtt,reply:null,body:{op:'sync',token:p.token,inputSeq:++c.inputSeq,input:{keys:s.failed?[]:[...b.keys],yaw:s.yaw,pitch:s.pitch,warningAck:warningList(s).map(w=>w.id)},motion:{version:MOTION_VERSION,epoch:c.motionEpoch,latest:c.motionSeq,frames:c.motionFrames.slice(0,MAX_MOTION_BATCH).map(v=>v.frame)},commands:c.queue.slice(0,16)}};
  }
  assert(['x','y','z','yaw','pitch'].every(k=>Number.isFinite(s[k])));
 }
 for(const a of room.shared.haunt){kinds.add(a.kind);if(a.warningId&&!ctx.seen.has(a.warningId)){ctx.seen.add(a.warningId);spawns++;}if(a.pursuit)pursuit++;}
 for(const event of room.events.filter(e=>e.seq>ctx.lastEvent)){ctx.lastEvent=Math.max(ctx.lastEvent,event.seq);if(event.type==='capture'){captures++;const p=Object.values(room.players).find(p=>p.id===event.player);if(p?.state.netHitProtected||p?.motionOutstanding>0)staleCaptures++;}if(event.type==='revive')revives++;if(event.type==='cargo'){if(event.result==='picked')pickups++;if(event.result==='delivered')deliveries++;}if(event.type==='signal')signals++;if(event.type==='anomaly')anomalies++;}
 if(f%600===0){cargoWorldMiss=Math.max(cargoWorldMiss,...Object.values(room.players).map(p=>p.cargoWorldMiss??0));maxBytes=Math.max(maxBytes,serializeRoom(room).length);assert(room.events.length<=28);assert(room.shared.states.every((v,i)=>v!=='CARRIED'||Object.values(room.players).filter(p=>p.state.carried===i).length===1));}
 steps++;
}
console.log('DRIFT_RESULT '+JSON.stringify({count,level,seed:process.env.QA_SEED??413,players:drift.map(d=>({maxBurstSec:d.peakBurst/60,maxBurstDistance:d.peakBurstDistance,max1s:d.peak1s,maxReverse1s:d.peakReverse1s,early5min:d.early,late5min:d.late,total:d.total}))}));
console.log('FRAME_TRACE '+JSON.stringify(frameTrace));console.log('REBASE_TRACE '+JSON.stringify(rebaseTrace));
console.log('DIVERGENCE_TRACE '+JSON.stringify(divergenceTrace));
console.log('MIXED_RESULT '+JSON.stringify({count,level,seconds:720,steps,rounds,requests,captures,staleCaptures,revives,pickups,deliveries,signals,anomalies,spawns,pursuit,kinds:[...kinds],maxShift,maxCorrection,correctionSum,cameraChanges,freezeFrames,maxPending,maxBytes,maxAckResidual,maxAckVertical,recoveryFrames,maxRebase,maxViewJump,maxActualViewJump,rebases,cargoWorldMiss,realSeconds:(performance.now()-started)/1000}));
assert.equal(cameraChanges,0);assert.equal(staleCaptures,0);assert(maxShift<.5);assert.equal(freezeFrames,0,'long-session input starvation');
// Provisional release gates: do not pass merely because single-frame displacement is small.
const failures=[];for(const [i,d] of drift.entries()){if(d.peak1s>.67)failures.push(`worker ${i}: >0.67m correction in 1s (${d.peak1s})`);if(d.peakReverse1s>.18)failures.push(`worker ${i}: >0.18m reverse correction in 1s (${d.peakReverse1s})`);if(d.peakBurstDistance>1.2)failures.push(`worker ${i}: >1.2m continuous correction (${d.peakBurstDistance})`);}
if(!(spawns>0&&pursuit>0))failures.push('natural threat missing');
// The visible correction cap alone must not conceal a divergent authoritative pose.
if(maxAckResidual>.001||maxAckVertical>.001)failures.push(`authoritative checkpoint differs by >1mm (${maxAckResidual} horizontal, ${maxAckVertical} vertical)`);
if(maxRebase>.05)failures.push(`physics replay displacement exceeds 0.05m (${maxRebase})`);
if(maxViewJump>.05)failures.push(`estimated visual discontinuity exceeds 0.05m (${maxViewJump})`);
if(maxActualViewJump>.05)failures.push(`collision-safe rendered camera discontinuity exceeds 0.05m (${maxActualViewJump})`);
if(cargoWorldMiss)failures.push(`server-issued cargo world expired or missing (${cargoWorldMiss})`);
assert.equal(failures.length,0,failures.join('; '));
