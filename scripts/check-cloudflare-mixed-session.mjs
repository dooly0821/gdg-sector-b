import assert from 'node:assert/strict';
import {serializeRoom,snapshot} from '../server/room-core.js';
import {QaRooms,reply as wireReply} from '../cloudflare/qa-room.js';
import {createScene,step,handlingTarget,nextTarget,canUse,parcelBlocks} from '../dist/mission.js';
import {worldBounds,PHYSICS} from '../dist/movement.js';
import {indexBlocks,segmentFree} from '../dist/haunt-navigation.js';
import {lockerDoorBlocks} from '../dist/lockers.js';
import {CoopClient,applyCoopSnapshot,advanceCoopPrediction} from '../dist/multiplayer.js';
import {MAX_MOTION_BATCH,MOTION_VERSION} from '../dist/motion-input.js';
import {warningList} from '../dist/threat-warning.js';
import {findReviveTarget} from '../dist/revive.js';
let seed=413;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const count=+process.env.QA_PLAYERS,level=process.env.QA_LEVEL,dt=1/60,[w]=createScene(level,4),nav=indexBlocks(w.blocks.concat(worldBounds)),distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
let now=1e5,rounds=0,steps=0,maxShift=0,maxCorrection=0,correctionSum=0,cameraChanges=0,freezeFrames=0,requests=0,captures=0,revives=0,pickups=0,deliveries=0,signals=0,anomalies=0,spawns=0,pursuit=0,maxPending=0,maxBytes=0,staleCaptures=0;
const kinds=new Set();
let wireSeq=0;
function wire(qa,body){const id=++wireSeq;const result=wireReply(qa,JSON.stringify({id,body}));assert.equal(result.id,id);assert.equal(result.status,200,JSON.stringify(result.data));return result.data;}
function setup(){const qa=new QaRooms({clock:()=>now}),first=wire(qa,{op:'create',nickname:'QA0',layoutRevision:4}),code=first.snapshot.room,room=qa.rooms.get(code),players=[Object.values(room.players).find(p=>p.token===first.token)];for(let i=1;i<count;i++){const j=wire(qa,{op:'join',room:code,nickname:'QA'+i,layoutRevision:4});players.push(Object.values(room.players).find(p=>p.token===j.token));}wire(qa,{op:'difficulty',room:code,token:first.token,level});wire(qa,{op:'start',room:code,token:first.token,level});for(const p of players)wire(qa,{op:'ready',room:code,token:p.token});const bots=players.map(p=>{const s={...p.state},c=new CoopClient();c.enableMotion=true;const snap=snapshot(room,p);c.accept({snapshot:snap});applyCoopSnapshot(s,snap,true);return {p,s,c,keys:new Set(),pending:null,next:now,lastEvent:0,hold:0};});return {qa,room,bots,lastEvent:0,seen:new Set()};}
let ctx=setup();rounds++;
const started=performance.now();
for(let f=1;f<=43200;f++){
 now=1e5+f*1000/60;const {room,bots}=ctx;
 if(room.phase!=='playing'){ctx=setup();rounds++;continue;}
 for(const [i,b] of bots.entries()){
  const {s,c,p}=b;
  if(b.pending&&!b.pending.reply&&now>=b.pending.at){b.pending.reply=wire(ctx.qa,{room:room.code,...b.pending.body});requests++;}
  if(b.pending?.reply&&now>=b.pending.returnAt){
   const reply=b.pending.reply,snap=reply.snapshot,prevFail=!!s.failed,prevHidden=!!s.coopHidden,look=[s.yaw,s.pitch],pos=[s.x,s.y,s.z];snap.netReceived=now;snap.netSample=now-b.pending.rtt/2;snap.netRtt=b.pending.rtt;c.accept(reply);applyCoopSnapshot(s,c.snapshot);
   if(!prevFail&&!s.failed&&prevHidden===!!s.coopHidden){if(s.yaw!==look[0]||s.pitch!==look[1])cameraChanges++;assert.deepEqual([s.x,s.y,s.z],pos,'network snap during active movement');}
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
    const before=[s.x,s.z];advanceCoopPrediction(s,w.blocks,parcelBlocks(s).concat(lockerDoorBlocks(s)),dt,now);const nudged=Math.hypot(s.x-before[0],s.z-before[1]);maxCorrection=Math.max(maxCorrection,nudged);correctionSum+=nudged;maxShift=Math.max(maxShift,Math.hypot(s.x-pos[0],s.z-pos[1]));
   }else freezeFrames++;
   maxPending=Math.max(maxPending,c.motionFrames.length);
  }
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
 if(f%600===0){maxBytes=Math.max(maxBytes,serializeRoom(room).length);assert(room.events.length<=28);assert(room.shared.states.every((v,i)=>v!=='CARRIED'||Object.values(room.players).filter(p=>p.state.carried===i).length===1));}
 steps++;
}
console.log('CF_WIRE_MIXED_RESULT '+JSON.stringify({count,level,seconds:720,steps,rounds,requests,captures,staleCaptures,revives,pickups,deliveries,signals,anomalies,spawns,pursuit,kinds:[...kinds],maxShift,maxCorrection,correctionSum,cameraChanges,freezeFrames,maxPending,maxBytes,realSeconds:(performance.now()-started)/1000}));
assert.equal(cameraChanges,0);assert.equal(staleCaptures,0);assert(maxShift<.5);assert.equal(freezeFrames,0,'long-session input starvation');assert(spawns>0&&pursuit>0,'natural threat missing');
