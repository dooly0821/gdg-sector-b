import assert from 'node:assert/strict';
import {createRoom,operateRoom,tickRoom,snapshot,serializeRoom} from '../server/room-core.js';
import {createScene,step,pickupTargetByIndex,canUse,handlingTarget,parcelBlocks,CONFIG} from '../dist/mission.js';
import {docksFor} from '../dist/dispatch-bays.js';
import {PHYSICS,movementBlocks,stairTop,worldBounds} from '../dist/movement.js';
import {packMotion,MOTION_VERSION,MAX_MOTION_BATCH} from '../dist/motion-input.js';
import {CoopClient,applyCoopSnapshot,advanceCoopPrediction} from '../dist/multiplayer.js';
import {lockerTarget} from '../dist/lockers.js';
import {powerTarget} from '../dist/facility-actions.js';
let seed=20261201;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const test=process.env.QA_CASE??'cargo',count=Number(process.env.QA_PLAYERS??3),revision=Number(process.env.QA_LAYOUT??3),start=performance.now(),level=process.env.QA_LEVEL??'normal',[w]=createScene(level,revision),blocks=w.blocks;
let now=100000;const {room,player}=createRoom('ENDUR3',now,'QA Worker 1',revision);
const players=[player];for(let i=2;i<=count;i++){const r=operateRoom(room,{op:'join',nickname:'QA Worker '+i,layoutRevision:revision},now);players.push(Object.values(room.players).find(p=>p.token===r.token));}
operateRoom(room,{op:'start',token:player.token,level},now);for(const p of players)operateRoom(room,{op:'ready',token:p.token},now);
assert.equal(room.shared.states.length,[0,30,40,50,70][count]);assert.equal(room.phase,'playing');
const q=room.shared,empty=new Set();
let calls=0,maxTick=0,maxBytes=0,baselineBytes=serializeRoom(room).length,peakHeap=0,events=0;
function health(){const bytes=serializeRoom(room).length;maxBytes=Math.max(maxBytes,bytes);peakHeap=Math.max(peakHeap,process.memoryUsage().heapUsed);assert(room.events.length<=28);for(const p of players)assert(['x','y','z','yaw','pitch','vx','vy','vz'].every(k=>Number.isFinite(p.state[k])));assert.equal(new Set(q.deliveryOrder).size,q.deliveryOrder.length);assert(q.states.every((v,i)=>v!=='CARRIED'||players.filter(p=>p.state.carried===i).length===1));}
function advance(ms,refresh=true){now+=ms;for(const p of players){p.lastSeen=now;if(refresh)p.lastInputAt=now;}const t=performance.now();tickRoom(room,now);maxTick=Math.max(maxTick,performance.now()-t);}
function sync(p,commands=[],keys=[],motion){calls++;return operateRoom(room,{op:'sync',token:p.token,inputSeq:(p.lastInputSeq??0)+1,input:{keys,yaw:p.state.yaw,pitch:p.state.pitch},commands,...(motion?{motion}:{})},now);}
function bind(p){const s=p.state;return {...s,cargo:q.cargo,states:q.states,parked:q.parked,deliveryOrder:q.deliveryOrder,deliveryBays:q.deliveryBays,lockers:q.lockers,lockerRevision:q.lockerRevision,difficultyLevel:level,elapsed:q.elapsed,cargoDeadlines:q.cargoDeadlines};}
if(test==='cargo'){
 // Assisted approach fixture only: real server use/handling/placement/state, no direct cargo state writes.
 q.hauntDirector.delay=1e8;q.haunt=[];
 const geom=movementBlocks(blocks).concat(worldBounds);
 function approach(p,target,dock=false){
  const [x,y,z]=target.pos,base=bind(p),others=parcelBlocks(base).filter(b=>dock||!(Math.abs((b[0]+b[2])/2-x)<.01&&Math.abs((b[1]+b[3])/2-z)<.01&&Math.abs(b[4]-y)<.01));
  const local=geom.concat(others).filter(b=>b[0]<x+3&&b[2]>x-3&&b[1]<z+3&&b[3]>z-3);
  for(const d of [1.2,1.5,1.75,1.0,1.9,.8,2.2])for(let i=0;i<32;i++){
   const angle=i*Math.PI/16,px=x+Math.sin(angle)*d,pz=z+Math.cos(angle)*d;
   const near=local.filter(b=>Math.hypot(px-Math.max(b[0],Math.min(b[2],px)),pz-Math.max(b[1],Math.min(b[3],pz)))<.255);
   const h=b=>b[6]==='stair-ramp'?stairTop(b,px,pz):b[5];
   const floors=[...new Set([0,...near.map(h).filter(v=>v>=0&&v<=y+.6)])].sort((a,b)=>Math.abs(a-y)-Math.abs(b-y));
   for(const py of floors){if(near.some(b=>py<h(b)-.012&&py+1.7>b[4]+.012))continue;
    const s={...base,x:px,y:py,z:pz,vx:0,vy:0,vz:0,grounded:true,bodyHeight:1.7,yaw:Math.atan2(px-x,pz-z),pitch:Math.max(-1.3,Math.min(1.3,Math.atan2(y+(dock?.65:.24)-py-CONFIG.eye,d)))};
    if(!canUse(s,target,blocks)||(!dock&&(lockerTarget(s,blocks)||powerTarget(s,blocks))))continue;
    if(dock&&!handlingTarget(s,blocks)?.dock)continue;
    Object.assign(p.state,{x:s.x,y:s.y,z:s.z,yaw:s.yaw,pitch:s.pitch,vx:0,vy:0,vz:0,grounded:true,bodyHeight:1.7,collisionRecovery:false,escapeRoute:null});
    return true;
   }
  }return false;
 }
 let picked=0,delivered=0,failures=[],attempts=0;
 for(let pass=0;pass<3&&delivered<50;pass++){
  for(let i=0;i<50;i++){
   if(q.states[i]==='DELIVERED')continue;const p=players[i%3];if(p.state.carried>=0)continue;
   const target=pickupTargetByIndex(bind(p),i);if(!target||!approach(p,target)){failures.push({i,phase:'approach',pos:target?.pos});continue;}
   attempts++;sync(p,[{seq:p.commandSeq+1,type:'use',cargoIndex:i}]);for(let k=0;k<14;k++)advance(34);
   if(p.state.carried!==i){failures.push({i,phase:'pickup',pos:target.pos,events:room.events.slice(-2)});continue;}picked++;
   let ok=false;for(const [bay,pos] of docksFor(level).entries()){if(approach(p,{dock:true,bay,id:'bay'+bay,pos},true)){ok=true;break;}}
   if(!ok){failures.push({i,phase:'dock approach'});break;}
   sync(p,[{seq:p.commandSeq+1,type:'use'}]);for(let k=0;k<17;k++)advance(34);
   if(q.states[i]!=='DELIVERED'){failures.push({i,phase:'deliver',events:room.events.slice(-2)});continue;}delivered++;health();
  }
 }
 console.log('CARGO_RESULT '+JSON.stringify({picked,delivered,attempts,phase:room.phase,elapsed:q.elapsed,failures:failures.slice(0,30),calls,maxTick,maxBytes,realSeconds:(performance.now()-start)/1000}));assert.equal(delivered,50);assert.equal(room.phase,'complete');
}
if(test==='motion'){
 // 180 game seconds, identical inputs in local prediction and authoritative replay.
 // Disable encounters only in this movement isolation case; the quest and clock cases are separate.
 q.hauntDirector.delay=1e8;q.haunt=[];
 const locals=[],clients=[];for(const p of players){const c=new CoopClient();c.enableMotion=true;const snap=snapshot(room,p);snap.netReceived=now;snap.netSample=now;snap.netRtt=120;c.accept({snapshot:snap});const local={...p.state};applyCoopSnapshot(local,snap,true);locals.push(local);clients.push(c);}
 let maxError=0,maxWarp=0,maxPending=0,hard=0,missed=0,vertical=0,dup=0,maxAckLag=0,backlogRecovered=0,maxCorrection=0,cameraChanges=0;
 for(let frame=1;frame<=72000;frame++){
  for(let i=0;i<count;i++){
   const s=locals[i],c=clients[i],phase=Math.floor((frame+i*43)/90)%8,keys=new Set([['KeyW','ShiftLeft'],['KeyD'],['KeyS'],['KeyA'],['KeyW','ShiftLeft'],['KeyC','KeyW'],[],['KeyW']][phase]);
   const yaw=(i*.7+Math.floor(frame/180)*.83)%(Math.PI*2),pitch=0,jump=frame%120===45,slide=frame%240===100;
   assert(c.canRecordMotion(),'input buffer exhausted');s.yaw=yaw;s.pitch=pitch;const x=s.x,y=s.y,z=s.z;if(slide)s.slideRequested=true;step(s,keys,blocks,1/60,jump);maxWarp=Math.max(maxWarp,Math.hypot(s.x-x,s.z-z));if(s.y-y>vertical){vertical=s.y-y;if(vertical>.26)console.log('VERTICAL_PEAK '+JSON.stringify({frame,i,before:[x,y,z],after:[s.x,s.y,s.z],vy:s.vy,grounded:s.grounded,keys:[...keys],jump,slide}));}
   c.recordMotion(s,keys,jump,slide,100000+frame/60*1000);maxPending=Math.max(maxPending,c.motionFrames.length);
  }
  const within=frame%3600;const interval=frame%15===0&&!(within>=1500&&within<1590);if(!interval)continue;
  now=100000+frame/60*1000;
  for(let i=0;i<count;i++){
   const p=players[i],c=clients[i],s=locals[i];const body={op:'sync',token:p.token,inputSeq:(p.lastInputSeq??0)+1,input:{keys:[],yaw:s.yaw,pitch:s.pitch},motion:{version:MOTION_VERSION,epoch:c.motionEpoch,frames:c.motionFrames.slice(0,MAX_MOTION_BATCH).map(a=>a.frame)},commands:[]};
   const t=performance.now(),r=operateRoom(room,body,now);calls++;maxTick=Math.max(maxTick,performance.now()-t);
   r.snapshot.netReceived=now+125;r.snapshot.netSample=now;r.snapshot.netRtt=250;c.accept(r);
   const lag=frame-r.snapshot.motionAck;maxAckLag=Math.max(maxAckLag,lag);if(lag){missed++;assert(within===1590&&lag<=9,'unexpected unacknowledged frames');assert(c.motionDrain,'catch-up poll must be prioritized');}if(within===1605){assert.equal(lag,0,'backlog must drain on next poll');backlogRecovered++;}const err=Math.hypot(r.snapshot.self.x-s.x,r.snapshot.self.z-s.z,r.snapshot.self.y-s.y);if(r.snapshot.motionAck===frame)maxError=Math.max(maxError,err);const look=[s.yaw,s.pitch],beforePos=[s.x,s.y,s.z];applyCoopSnapshot(s,r.snapshot);if(s.yaw!==look[0]||s.pitch!==look[1])cameraChanges++;assert.deepEqual([s.x,s.y,s.z],beforePos,'snapshot displaced live worker');maxCorrection=Math.max(maxCorrection,Math.hypot(...s.netCorrection));hard+=s.netHardCorrections??0;
   if(frame%600===0){const before=p.state.steps;const d=operateRoom(room,body,now);calls++;assert.equal(d.snapshot.motionAck,r.snapshot.motionAck);assert.equal(p.state.steps,before);dup++;}
  }
  if(frame%600===0){health();console.log('MOTION_PROGRESS '+JSON.stringify({seconds:frame/60,maxError,maxWarp,vertical,maxPending,missed,hard,maxBytes}));}
 }
 console.log('MOTION_RESULT '+JSON.stringify({seconds:1200,calls,simElapsed:q.elapsed,maxError,maxWarp,vertical,maxPending,missed,hard,dup,maxAckLag,backlogRecovered,maxCorrection,cameraChanges,maxBytes,baselineBytes,maxTick,peakHeap,realSeconds:(performance.now()-start)/1000}));assert(maxWarp<=.26);assert(vertical<=PHYSICS.stepHeight+Math.sqrt(2*PHYSICS.gravity*(PHYSICS.jumpHeight+PHYSICS.hopHeightBonus))/60+.006,'step plus jump vertical bound');assert.equal(backlogRecovered,20*count);assert.equal(cameraChanges,0);assert.equal(hard,0);assert(maxCorrection<.001);assert(clients.every(c=>c.motionFrames.length===0));assert(maxError<.001);
}
if(test==='clock'){
 // One virtual hour of server time with three connected stationary workers.
 // Encounters intentionally disabled to isolate persistence/event/time behavior.
 q.hauntDirector.delay=1e8;q.haunt=[];
 for(const p of players){p.motionMode=true;p.motionAck=0;}
 let anomalies=0,last=0;
 for(let i=1;i<=9000;i++){advance(400);assert.equal(room.phase,'playing');assert(q.elapsed>=last);last=q.elapsed;if(i%150===0){health();anomalies+=room.events.filter(x=>x.type==='anomaly').length;console.log('CLOCK_PROGRESS '+JSON.stringify({seconds:Math.round(q.elapsed),bytes:serializeRoom(room).length,maxTick}));}}
 console.log('CLOCK_RESULT '+JSON.stringify({seconds:q.elapsed,calls,ticks:9000,baselineBytes,maxBytes,peakHeap,maxTick,eventBuffer:room.events.length,realSeconds:(performance.now()-start)/1000}));assert(q.elapsed>=3599.9);assert(maxBytes<baselineBytes+100000);
}
