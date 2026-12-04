// Sector X cooperative simulation. Independent of Sector B and its room keys.
import {randomBytes} from 'node:crypto';
import {acceptMacro,pruneMacros,publicMacro} from '../dist/team-macro.js';
import {createSectorX,X_SPAWN,X_CARGO_PICKUPS,createXLockerState,xDoorBlocks,xLockerHidden,xShelfHidden,xLockerTarget,useXLocker,advanceXLockers,xDeliveryTarget} from '../dist/sector-x-map.js';
import {createXCargoStock,xCargoTarget,takeXCargo,placeXCargo,releaseXCargo} from '../dist/sector-x-cargo-spawn.js';
import {X_REVIVE_SECONDS,X_DT,decodeXMotion,stepXMotion,X_MAX_BATCH,X_MAX_QUEUE,X_INPUT_TIMEOUT_MS,X_MOTION_CREDIT,X_HOLD_FRESH_SECONDS} from '../dist/sector-x-motion.js';
import {BOSS_CELLS} from '../dist/sector-x-boss-cells.js';
import {touchingBody} from '../dist/sector-x-body.js';
import {buildXBodyIndex,queryXBody} from '../dist/sector-x-body-index.js';
import {newEncounter,stepEncounter,attackHit,comboFollowUpBlocked,activeZone,makeImpact,stepBodyContact,behindLocker} from '../dist/sector-x-encounter.js';
import {newEvolution,stepEvolution,newBossMotion,awakenBoss,updateBossMotion,updateAwakenedMotion} from '../dist/sector-x-boss.js';
const rand=n=>randomBytes(n).toString('hex');
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const check=(v,message,status)=>{if(!v)fail(message,status);};
const world=createSectorX(),cover=world.blocks.filter(b=>b[6]==='locker-shell'),DT=X_DT;
const downedKeys=new Set(['KeyC']);
const keysAllowed=new Set(['KeyW','KeyA','KeyS','KeyD','KeyC','KeyV','ShiftLeft','ShiftRight','Space','KeyE']);
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),finite=(n,f)=>Number.isFinite(n)?n:f;
const alive=p=>p.hp>0;
const players=r=>Object.values(r.players);
function spawn(slot,doubleJump=false){return {xDoubleJump:doubleJump,airJumpUsed:false,x:X_SPAWN[0]+(slot-1.5)*.85,y:0,z:X_SPAWN[2],yaw:0,pitch:0,vx:0,vy:0,vz:0,grounded:true,bodyHeight:1.7,elapsed:0,steps:0,carried:-1};}
function add(r,now,name){const slot=[0,1,2,3].find(i=>!players(r).some(p=>p.slot===i));check(slot!==undefined,'방이 가득 찼습니다.',409);check(typeof name==='string'&&name.trim().length>=2&&name.trim().length<=12,'닉네임은 2~12자입니다.');name=name.trim();check(!players(r).some(p=>p.name.toLowerCase()===name.toLowerCase()),'중복 닉네임입니다.',409);
 const p={id:rand(6),token:rand(24),slot,name,state:spawn(slot,r.doubleJump===true),hp:100,hits:0,impact:null,hitGrace:0,lastHit:'',contactCooldown:0,warnAck:0,frameAck:0,frameAccepted:0,pending:[],motionMode:false,motionCredit:0,motionStopped:false,lastMotionAt:0,lastSeen:now,lastInput:now,seq:0,useAck:0,useResult:'',keys:[],jump:false,ready:false,carry:null,revive:0};r.players[p.id]=p;if(!r.host)r.host=p.id;return p;}
export function createXRoom(code,now,name,seed){const r={code,epoch:rand(12),host:null,phase:'lobby',players:{},lastTick:now,revision:0,elapsed:0,debt:0,delivered:0,goal:70,discardedMs:0,shared:{},lockers:createXLockerState(),cargo:X_CARGO_PICKUPS.map(p=>({...p,ready:0})),encounter:newEncounter(seed),evolution:newEvolution(),hitIds:[],lastAttackSeq:0,motion1:newBossMotion(),motion2:newBossMotion(),tickCount:0,bossForm:0};r.encounter.next=null;r.encounter.hardcore=true;r.encounter.balanceV2=true;r.doubleJump=true;r.cargo=createXCargoStock(world.blocks,r.encounter.seed);const p=add(r,now,name);return {room:r,player:p};}
const hidden=(r,p)=>!!(xLockerHidden(p.state,r.lockers)||xShelfHidden(p.state,world.blocks));
function drop(r,p){
 if(p.carry===null)return;
 if(p.carryReserved)releaseXCargo(r.cargo,p.carry,r.elapsed,world.blocks,r.encounter.seed);
 else if(!r.encounter.hardcore){const c=r.cargo.find(c=>c.id===p.carry);if(c)c.ready=Math.min(c.ready,r.elapsed);}
 p.carry=null;p.carryReserved=false;
}
function remove(r,p){drop(r,p);delete r.players[p.id];if(r.host===p.id)r.host=players(r).sort((a,b)=>a.slot-b.slot)[0]?.id??null;if(!r.host)r.phase='closed';else if(r.phase==='loading'&&players(r).length<2){r.phase='lobby';for(const a of players(r))a.ready=false;}}
function use(r,p){
 if(!alive(p)||r.phase!=='playing'||r.delivered>=r.goal)return '작업할 수 없는 상태입니다.';
 if(r.evolution.active)return '각성 중 · 잠시 대기';
 if(p.impact?.age<(p.impact?.staggerTime??0))return '경직 중 · 회복 후 다시 시도';
 const s=p.state;
 if(players(r).some(a=>!alive(a)&&Math.abs(a.state.y-s.y)<.65&&Math.hypot(a.state.x-s.x,a.state.z-s.z)<1.5))return '팀원 구조 · E키 '+X_REVIVE_SECONDS+'초 유지';
 if(hidden(r,p))return useXLocker(s,r.lockers);
 const bay=xDeliveryTarget(s);
 if(p.carry!==null&&bay){
  if(p.carryReserved)releaseXCargo(r.cargo,p.carry,r.elapsed,world.blocks,r.encounter.seed,{delivered:true,hardcore:r.encounter.hardcore});
  p.carry=null;p.carryReserved=false;r.delivered=Math.min(r.goal,r.delivered+1);return '배송 완료 · '+bay.label+' · '+r.delivered+'/'+r.goal;
 }
 const l=xLockerTarget(s);
 if(p.carry!==null){
  if(l)return useXLocker(s,r.lockers,l);
  if(!p.carryReserved)return '기존에 든 화물은 배송 구역에 내려주세요.';
  if(!placeXCargo(r.cargo,p.carry,s,r.elapsed,world.blocks,xDoorBlocks(r.lockers,s)))return '바닥이 평평하고 빈 곳에 내려놓으세요.';
  p.carry=null;p.carryReserved=false;return '화물 내려놓기 완료';
 }
 const c=xCargoTarget(r.cargo,s,r.elapsed);
 if(c){p.carry=takeXCargo(c,r.elapsed);p.carryReserved=true;return '화물 집기 완료';}
 return l?useXLocker(s,r.lockers,l):'화물 또는 캐비넷에 가까이 이동하세요.';
}
function discardFrames(p,frames,reason){for(const f of frames??[]){const input=decodeXMotion(f);if(input&&input.useSeq>p.useAck){p.useAck=input.useSeq;p.useResult=reason;}}}
function hit(r,p,z){const impact=makeImpact(z.id,r.encounter.phase,p.state,{...z,name:(z.floorIndex+1)+'F '+z.name});p.hp=Math.max(0,p.hp-impact.damage);p.hits++;p.lastHit=impact.name;p.hitGrace=Math.max(.35,impact.staggerTime+.25);p.impact=p.hp?impact:null;if(!p.hp){drop(r,p);p.keys=[];p.jump=false;p.state.vx=p.state.vy=p.state.vz=0;p.revive=0;}}
const poseCache=new WeakMap();
function bossPose(r){
 const e=r.evolution,form=r.bossForm??0,m=form===2?r.motion2:r.motion1;
 if(!form||!m.root||r.evolution.active||r.motion1.t<5.5)return null;
 if(!Array.isArray(m.root)&&!(m.root instanceof Float32Array))return null;
 return {form,root:m.root,bones:m.contactBones??m.bones};
}
function bodyNear(r,p){
 const pose=bossPose(r);if(!pose)return [];
 if(Math.hypot(p.state.x+14,p.state.z-63)>46)return [];
 let cached=poseCache.get(r);if(!cached||cached.tick!==r.tickCount){cached={tick:r.tickCount,index:buildXBodyIndex(BOSS_CELLS[pose.form-1],pose)};poseCache.set(r,cached);}
 return queryXBody(cached.index,p.state);
}
function finishDown(r,p){if(p.hp>0)return;drop(r,p);p.keys=[];p.jump=false;discardFrames(p,p.pending,'다운 상태 · 작업 취소');p.pending=[];p.frameAck=p.frameAccepted;p.motionCredit=0;p.motionStopped=true;p.state.vx=p.state.vy=p.state.vz=0;p.revive=0;}
function tick(r){r.elapsed+=DT;r.tickCount=(r.tickCount??0)+1;
 const living=players(r).filter(alive);advanceXLockers(r.lockers,DT,living.map(p=>p.state));
 for(const p of living){
  const body=bodyNear(r,p);
  // Room time is shared, but each accepted motion frame owns exactly two
  // physics substeps. Missing packets are NOT neutral movement frames.
  p.motionCredit=Math.min(X_MOTION_CREDIT,(p.motionCredit??0)+1);
  if(!p.motionMode||p.motionStopped){
   const frame={keys:new Set(p.motionStopped?[]:p.keys),yaw:p.state.yaw,pitch:p.state.pitch,jump:!p.motionStopped&&p.jump,useSeq:0};
   stepXMotion(p.state,p,frame,world.blocks,r.lockers,body);p.jump=false;
   if(p.motionStopped)p.motionCredit=0;
  }else{
   const count=Math.min(3,p.pending.length,p.motionCredit);
   for(let i=0;i<count;i++){
    const frame=decodeXMotion(p.pending.shift());if(!frame)continue;
    p.motionCredit--;p.frameAck=frame.seq;p.keys=[...frame.keys];p.lastMotionAt=r.elapsed;
    stepXMotion(p.state,p,frame,world.blocks,r.lockers,body);
    if(frame.useSeq>p.useAck){p.useAck=frame.useSeq;p.useResult=p.inputStale||p.frameAccepted-frame.seq>24?'입력 지연 · E키를 다시 누르세요.':use(r,p);}
   }
  }
  stepBodyContact(p,DT,{...p.state,hidden:hidden(r,p)},touchingBody(p.state,body),r.delivered,body.length>0);
  if(!p.hp)finishDown(r,p);
  if(p.state.y<-.5){const elapsed=p.state.elapsed;drop(r,p);p.state=spawn(p.slot,r.doubleJump===true);p.state.elapsed=elapsed;}
 }
 for(const p of players(r).filter(p=>!alive(p))){
  // A downed player has no input, but must finish falling to a surface that
  // teammates can reach. Use the same map collision (including stairs).
  if(!p.state.grounded){
   stepXMotion(p.state,p,{keys:downedKeys,yaw:p.state.yaw,pitch:p.state.pitch,jump:false},world.blocks,r.lockers);
   if(p.state.y<-.5){const elapsed=p.state.elapsed;p.state=spawn(p.slot,r.doubleJump===true);p.state.elapsed=elapsed;}
  }
  const helper=players(r).some(a=>alive(a)&&!a.motionStopped&&!a.inputStale&&(!a.motionMode||r.elapsed-a.lastMotionAt<=X_HOLD_FRESH_SECONDS)&&a.keys.includes('KeyE')&&!(a.impact&&a.impact.age<a.impact.staggerTime)&&Math.abs(a.state.y-p.state.y)<.65&&Math.hypot(a.state.x-p.state.x,a.state.z-p.state.z)<1.5);p.revive=helper?p.revive+DT:0;if(p.revive+1e-9>=X_REVIVE_SECONDS){p.hp=50;p.hitGrace=3;p.revive=0;p.impact=null;p.keys=[];p.pending=[];p.frameAck=p.frameAccepted;p.motionCredit=0;p.motionStopped=p.motionMode;p.lastMotionAt=r.elapsed;}}
 if(r.delivered>=r.goal){r.phase='complete';r.encounter.attack=null;r.encounter.finished=true;for(const p of players(r)){p.keys=[];p.pending=[];p.frameAck=p.frameAccepted;}return;}
 if(!players(r).some(alive)){r.phase='failed';r.encounter.attack=null;return;}
 if(r.delivered<20)return;
 const was=r.evolution.active,v=stepEvolution(r.evolution,DT,r.delivered,true),e=r.encounter;
 awakenBoss(r.motion1);
 if(r.evolution.active&&!was){awakenBoss(r.motion2);r.motion2.yaw=r.motion1.yaw;for(const p of players(r))p.impact=null;e.attack=null;e.combo=false;r.hitIds=[];}
 if(!r.evolution.active&&was){e.attack=null;e.next=e.time+4;}
 const targets=players(r).map(p=>({id:p.id,...p.state,hidden:hidden(r,p),dead:!alive(p)})).sort((a,b)=>a.id.localeCompare(b.id));
 const target=targets.filter(p=>!p.hidden&&!p.dead),selected=target.length?target[e.seq%target.length]:{x:-14,y:0,z:83};
 if(!r.evolution.active){
  e.lastVisible={x:selected.x,y:selected.y,z:selected.z};e.next=e.next===null?Infinity:e.next;
  const before=e.attack,old=before?.progress??0;stepEncounter(e,DT,{...selected,hidden:true},r.delivered);
  if(e.seq!==r.lastAttackSeq){r.lastAttackSeq=e.seq;r.hitIds=[];}
  const a=e.attack;
  if(a?.stage==='active'||a===before&&a?.stage==='recover'&&old<1){
   const attack=a??before;if(attack){for(const p of players(r)){if(!alive(p)||p.hitGrace>0||comboFollowUpBlocked(attack,p)||r.hitIds.includes(p.id))continue;
    // In preview, an unacknowledged warning protects the client from a late hit.
    const z=activeZone(attack,p.state);if(!z||p.motionMode&&(p.warnAck!==e.seq||!(p.warnFloorMask&(1<<z.floorIndex))))continue;const pose={...p.state,hidden:hidden(r,p),covered:[2,4,5].includes(z.id)&&behindLocker(p.state,cover)};if(attackHit(attack,pose,attack===before?old:0,attack.progress)){r.hitIds.push(p.id);hit(r,p,z);finishDown(r,p);}}}
  }
  if(e.next===Infinity)e.next=null;
 }
 if(v.first){r.bossForm=1;updateBossMotion(r.motion1,DT,targets,r.delivered,r.evolution.active?null:e.attack);}
 else{r.bossForm=2;updateAwakenedMotion(r.motion2,DT,targets,r.delivered,r.evolution.active?null:e.attack,v.scale,r.evolution.active);}
}
export function serializeXRoom(r){return JSON.stringify(r,(k,v)=>ArrayBuffer.isView(v)?Array.from(k==='bones'||k==='contactBones'?v.subarray(0,80):v):v);}
function compactPose(r){const m=r.bossForm===2?r.motion2:r.motion1;if(!r.bossForm||!m.root)return null;const rounded=a=>Array.from(a??[],v=>Math.round(v*100000)/100000);return {form:r.bossForm,active:m.active,t:m.t,yaw:m.yaw,headYaw:m.headYaw,pitch:m.pitch,target:m.target,gesture:m.gesture,reach:m.reach??0,threatCount:m.threatCount??0,root:rounded(m.root),bones:rounded(Array.from(m.bones??[]).slice(0,80)),contactBones:rounded(Array.from(m.contactBones??[]).slice(0,80))};}
export function advanceXRoom(r,now){now=Math.max(r.lastTick,now);const realGap=(now-r.lastTick)/1000,delta=Math.min(.25,realGap);if(r.phase==='playing')r.discardedMs=(r.discardedMs??0)+Math.max(0,Math.round((realGap-delta)*1000));r.lastTick=now;
 for(const p of players(r)){if(now-p.lastSeen>90000){remove(r,p);continue;}p.inputStale=now-p.lastInput>X_INPUT_TIMEOUT_MS;if(p.inputStale){p.keys=[];p.jump=false;/* Keep acknowledged input history; transient loss is not a teleport. Explicit stop is a separate operation. */}}
 if(r.phase==='loading'&&players(r).length>=2&&players(r).every(p=>p.ready)){r.phase='playing';r.debt=0;for(const p of players(r))p.lastInput=now;return;}
 if(r.phase!=='playing')return;
 r.debt=Math.min(.25,r.debt+delta);const steps=Math.min(15,Math.floor((r.debt+1e-9)/DT));r.debt=Math.max(0,r.debt-steps*DT);for(let i=0;i<steps&&r.phase==='playing';i++)tick(r);
}
export function xSnapshot(r,p){return {room:r.code,phase:r.phase,host:r.host,you:p.id,revision:r.revision,serverTime:r.lastTick,simDiscardedMs:r.discardedMs??0,elapsed:r.elapsed,delivered:r.delivered,goal:r.goal,ack:p.seq,macroAck:p.macroAck??0,frameAck:p.frameAck,frameAccepted:p.frameAccepted,useAck:p.useAck,useResult:p.useResult,queuedFrames:p.pending.length,inputStale:!!p.inputStale,motionCredit:p.motionCredit??0,bossPose:compactPose(r),players:players(r).map(a=>({...publicMacro(a,r.lastTick),id:a.id,name:a.name,slot:a.slot,ready:a.ready,hp:a.hp,carry:a.carry,revive:a.revive,hidden:hidden(r,a),...Object.fromEntries(['x','y','z','yaw','pitch','vx','vy','vz','grounded','bodyHeight','steps'].map(k=>[k,a.state[k]]))})),self:{...p.state,hp:p.hp,hits:p.hits,impact:p.impact,lastHit:p.lastHit,carry:p.carry,hitGrace:p.hitGrace},lockers:r.lockers,cargo:r.cargo.map(({id,x,y,z,ready,generation})=>({id,x,y,z,ready,generation})),attack:r.encounter.attack,attackTime:r.encounter.time,attackSeq:r.encounter.seq,evolution:r.evolution};}
function recordWarningAck(r,p,seq,now){
 const e=r.encounter,a=e.attack;if(a?.stage!=='warn'||seq!==e.seq)return;
 // The request is read before advanceXRoom. Use that tick's bounded forward
 // projection so a lagged packet cannot acknowledge a warning from an older room clock.
 const pending=Math.min(.25,Math.max(0,(now-r.lastTick)/1000)+(r.debt??0));
 const ticks=Math.min(15,Math.floor((pending+1e-9)/DT));
 if(e.time-a.start+ticks*DT>a.warn-.65)return;
 const zone=activeZone(a,p.state);if(!zone)return; // only a damaging floor can be acknowledged
 if(p.warnAck!==seq){p.warnAck=seq;p.warnFloorMask=0;}
 // The explicit all-floor purge is one continuous, identically warned rule.
 // Changing floors should not turn that warning off after it was seen.
 const purge=zone.id===6&&a.zones?.length===3&&a.zones.every(z=>z.id===6);
 p.warnFloorMask=(p.warnFloorMask??0)|(purge?7:1<<zone.floorIndex);
}
export function operateXRoom(r,b,now,hostAuthorized=false){check(r&&r.phase!=='closed','방을 찾을 수 없습니다.',404);
 if(b.op==='join'){advanceXRoom(r,now);check(r.phase==='lobby','이미 게임이 시작되었습니다.',409);const p=add(r,now,b.nickname);r.revision++;return {token:p.token,snapshot:xSnapshot(r,p)};}
 const p=players(r).find(p=>p.token===b.token);check(p,'방 인증 만료',401);p.lastSeen=now;
 if(b.op==='sync'&&r.phase==='playing'&&alive(p)&&Array.isArray(b.frames)&&Number.isSafeInteger(b.seq)&&b.seq>p.seq){p.motionMode=true;p.inputStale=false;if(now-p.lastInput>500)p.hitGrace=Math.max(p.hitGrace,.75);p.lastInput=now;if(b.stop!==true)recordWarningAck(r,p,b.observedAttack,now);if(b.stop===true){discardFrames(p,p.pending,'입력 해제 · 작업 취소');p.pending=[];p.keys=[];p.jump=false;p.motionStopped=true;p.motionCredit=0;p.state.vx=p.state.vz=0;const fence=Number.isSafeInteger(b.fence)?Math.max(p.frameAccepted,Math.min(b.fence,p.frameAccepted+180)):p.frameAccepted;p.frameAck=p.frameAccepted=fence;}else{for(const raw of b.frames.slice(0,X_MAX_BATCH)){const frame=decodeXMotion(raw);if(!frame||frame.seq<=p.frameAccepted)continue;if(frame.seq!==p.frameAccepted+1||p.pending.length>=X_MAX_QUEUE)break;p.pending.push(raw);p.frameAccepted=frame.seq;p.motionStopped=false;}}}
 advanceXRoom(r,now);check(r.players[p.id],'방 인증 만료',401);
 pruneMacros(r.players,now);if(b.op==='sync'&&r.phase==='playing')acceptMacro(p,b.macro,now);
 if(b.op==='leave'){remove(r,p);r.revision++;return {left:true};}
 if(b.op==='start'){check(r.host===p.id&&hostAuthorized,'방장 인증이 필요합니다.',403);check(r.phase==='lobby'&&players(r).length>=2,'최소 2인 대기실에서 시작하세요.',409);r.phase='loading';for(const a of players(r))a.ready=false;}
 else if(b.op==='ready'){check(r.phase==='loading'||r.phase==='playing','준비 중인 방이 아닙니다.',409);p.ready=true;if(r.phase==='loading'&&players(r).length>=2&&players(r).every(a=>a.ready)){r.phase='playing';r.debt=0;for(const a of players(r))a.lastInput=now;}}
 else if(b.op==='sync'){if(r.phase==='playing'&&alive(p)&&Number.isSafeInteger(b.seq)&&b.seq>p.seq){p.seq=b.seq;p.lastInput=now;if(!p.motionMode){p.keys=Array.isArray(b.keys)?[...new Set(b.keys.filter(k=>keysAllowed.has(k)))]:[];p.state.yaw=clamp(finite(b.yaw,p.state.yaw),-Math.PI*2,Math.PI*2);p.state.pitch=clamp(finite(b.pitch,p.state.pitch),-1.3,1.3);p.jump=!!b.jump;if(Number.isSafeInteger(b.useSeq)&&b.useSeq>p.useAck){p.useAck=b.useSeq;p.useResult=use(r,p);}}}}
 else check(b.op==='status','잘못된 요청입니다.');
 r.revision++;return {snapshot:xSnapshot(r,p)};
}
