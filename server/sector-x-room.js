// Sector X cooperative simulation. Independent of Sector B and its room keys.
import {randomBytes} from 'node:crypto';
import {createSectorX,X_SPAWN,X_CARGO_PICKUPS,createXLockerState,xDoorBlocks,xLockerHidden,xShelfHidden,xLockerTarget,useXLocker,advanceXLockers,xDeliveryTarget} from '../dist/sector-x-map.js';
import {move,PHYSICS} from '../dist/sector-x-movement.js';
import {newEncounter,stepEncounter,attackHit,activeZone,makeImpact,tickImpact,behindLocker} from '../dist/sector-x-encounter.js';
import {newEvolution,stepEvolution} from '../dist/sector-x-boss.js';
const rand=n=>randomBytes(n).toString('hex');
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const check=(v,message,status)=>{if(!v)fail(message,status);};
const world=createSectorX(),cover=world.blocks.filter(b=>b[6]==='locker-shell'),DT=1/PHYSICS.hz;
const keysAllowed=new Set(['KeyW','KeyA','KeyS','KeyD','KeyC','KeyV','ShiftLeft','ShiftRight','Space','KeyE']);
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),finite=(n,f)=>Number.isFinite(n)?n:f;
const alive=p=>p.hp>0;
const players=r=>Object.values(r.players);
function spawn(slot){return {x:X_SPAWN[0]+(slot-1.5)*.85,y:0,z:X_SPAWN[2],yaw:0,pitch:0,vx:0,vy:0,vz:0,grounded:true,bodyHeight:1.7,elapsed:0,steps:0,carried:-1};}
function add(r,now,name){const slot=[0,1,2,3].find(i=>!players(r).some(p=>p.slot===i));check(slot!==undefined,'방이 가득 찼습니다.',409);check(typeof name==='string'&&name.trim().length>=2&&name.trim().length<=12,'닉네임은 2~12자입니다.');name=name.trim();check(!players(r).some(p=>p.name.toLowerCase()===name.toLowerCase()),'중복 닉네임입니다.',409);
 const p={id:rand(6),token:rand(24),slot,name,state:spawn(slot),hp:100,hits:0,impact:null,hitGrace:0,lastHit:'',lastSeen:now,lastInput:now,seq:0,useAck:0,keys:[],jump:false,ready:false,carry:null,revive:0};r.players[p.id]=p;if(!r.host)r.host=p.id;return p;}
export function createXRoom(code,now,name,seed){const r={code,epoch:rand(12),host:null,phase:'lobby',players:{},lastTick:now,revision:0,elapsed:0,debt:0,delivered:0,goal:70,lockers:createXLockerState(),cargo:X_CARGO_PICKUPS.map(p=>({...p,ready:0})),encounter:newEncounter(seed),evolution:newEvolution(),hitIds:[],lastAttackSeq:0};r.encounter.next=null;const p=add(r,now,name);return {room:r,player:p};}
const hidden=(r,p)=>!!(xLockerHidden(p.state,r.lockers)||xShelfHidden(p.state,world.blocks));
function drop(r,p){if(p.carry!==null){const c=r.cargo.find(x=>x.id===p.carry);if(c)c.ready=Math.min(c.ready,r.elapsed);p.carry=null;}}
function remove(r,p){drop(r,p);delete r.players[p.id];if(r.host===p.id)r.host=players(r).sort((a,b)=>a.slot-b.slot)[0]?.id??null;if(!r.host)r.phase='closed';else if(r.phase==='loading'&&players(r).length<2)r.phase='lobby';}
function use(r,p){if(!alive(p)||r.phase!=='playing'||r.evolution.active||p.impact?.age<(p.impact?.staggerTime??0))return;
 const s=p.state;if(hidden(r,p)){useXLocker(s,r.lockers);return;}
 const bay=xDeliveryTarget(s);if(p.carry!==null&&bay){p.carry=null;r.delivered=Math.min(r.goal,r.delivered+1);return;}
 if(p.carry===null){const c=r.cargo.find(c=>c.ready<=r.elapsed&&Math.abs(s.y-c.y)<.65&&Math.hypot(s.x-c.x,s.z-c.z)<2);if(c){p.carry=c.id;c.ready=r.elapsed+8;return;}const l=xLockerTarget(s);if(l)useXLocker(s,r.lockers,l);}
}
function hit(r,p,z){const impact=makeImpact(z.id,r.encounter.phase,p.state,{...z,name:(z.floorIndex+1)+'F '+z.name});p.hp=Math.max(0,p.hp-impact.damage);p.hits++;p.lastHit=impact.name;p.hitGrace=Math.max(.35,impact.staggerTime+.25);p.impact=p.hp?impact:null;if(!p.hp){drop(r,p);p.keys=[];p.jump=false;p.state.vx=p.state.vy=p.state.vz=0;p.revive=0;}}
function tick(r){r.elapsed+=DT;
 const living=players(r).filter(alive);advanceXLockers(r.lockers,DT,living.map(p=>p.state));
 for(const p of living){const s=p.state,impact=tickImpact(p,DT,hidden(r,p));p.hitGrace=Math.max(0,p.hitGrace-DT);const staggered=!!impact?.staggered;if(staggered){s.jumpBuffer=0;s.slideTime=0;s.slideExit=0;s.slideRequested=false;s.vx=s.vz=0;}
  const held=new Set(staggered?p.keys.filter(k=>k==='KeyC'):p.keys);move(s,held,world.blocks,DT,!staggered&&p.jump,()=>0,xDoorBlocks(r.lockers,s),s.carried,impact);p.jump=false;
  if(s.y<-.5){const elapsed=s.elapsed;drop(r,p);p.state=spawn(p.slot);p.state.elapsed=elapsed;}
 }
 // Revive is continuous, floor-aware and server-timed. No accumulated remote keypresses.
 for(const p of players(r).filter(p=>!alive(p))){const helper=living.some(a=>a.keys.includes('KeyE')&&!a.impact?.staggerTime&&Math.abs(a.state.y-p.state.y)<.65&&Math.hypot(a.state.x-p.state.x,a.state.z-p.state.z)<1.5);p.revive=helper?p.revive+DT:0;if(p.revive>=1.7){p.hp=50;p.hitGrace=3;p.revive=0;p.impact=null;}}
 if(r.delivered>=r.goal){r.phase='complete';r.encounter.attack=null;r.encounter.finished=true;return;}
 if(!players(r).some(alive)){r.phase='failed';r.encounter.attack=null;return;}
 if(r.delivered<20)return;
 const was=r.evolution.active;stepEvolution(r.evolution,DT,r.delivered,true);
 const e=r.encounter;if(r.evolution.active){e.attack=null;e.combo=false;r.hitIds=[];return;}
 if(was){e.attack=null;e.next=e.time+4;}
 // The scheduler never consumes a hit for any player. All players share its exact timeline.
 const target=players(r).filter(p=>alive(p)&&!hidden(r,p)).sort((a,b)=>a.slot-b.slot);
 const selected=target.length?target[e.seq%target.length].state:{x:-14,y:0,z:83};
 e.next=e.next===null?Infinity:e.next;
 const before=e.attack,old=before?.progress??0;stepEncounter(e,DT,{...selected,hidden:true},r.delivered);
 if(e.seq!==r.lastAttackSeq){r.lastAttackSeq=e.seq;r.hitIds=[];}
 const a=e.attack;if(a?.stage==='active'){for(const p of players(r)){if(!alive(p)||p.hitGrace>0||r.hitIds.includes(p.id))continue;const pose={...p.state,hidden:hidden(r,p),covered:behindLocker(p.state,cover)};if(attackHit(a,pose,a===before?old:0,a.progress)){const z=activeZone(a,pose);if(z){r.hitIds.push(p.id);hit(r,p,z);}}}}
 if(e.next===Infinity)e.next=null;
}
export function advanceXRoom(r,now){now=Math.max(r.lastTick,now);const delta=Math.min(.25,(now-r.lastTick)/1000);r.lastTick=now;
 for(const p of players(r)){if(now-p.lastSeen>90000){remove(r,p);continue;}if(now-p.lastInput>350){p.keys=[];p.jump=false;}}
 if(r.phase!=='playing')return;
 r.debt=Math.min(.25,r.debt+delta);const steps=Math.min(30,Math.floor((r.debt+1e-9)/DT));r.debt=Math.max(0,r.debt-steps*DT);for(let i=0;i<steps&&r.phase==='playing';i++)tick(r);
}
export function xSnapshot(r,p){return {room:r.code,phase:r.phase,host:r.host,you:p.id,revision:r.revision,serverTime:r.lastTick,elapsed:r.elapsed,delivered:r.delivered,goal:r.goal,ack:p.seq,useAck:p.useAck,players:players(r).map(a=>({id:a.id,name:a.name,slot:a.slot,ready:a.ready,hp:a.hp,carry:a.carry,revive:a.revive,...a.state})),self:{...p.state,hp:p.hp,hits:p.hits,impact:p.impact,lastHit:p.lastHit,carry:p.carry,hitGrace:p.hitGrace},lockers:r.lockers,cargo:r.cargo,attack:r.encounter.attack,attackTime:r.encounter.time,attackSeq:r.encounter.seq,evolution:r.evolution};}
export function operateXRoom(r,b,now,hostAuthorized=false){check(r&&r.phase!=='closed','방을 찾을 수 없습니다.',404);
 if(b.op==='join'){advanceXRoom(r,now);check(r.phase==='lobby','이미 게임이 시작되었습니다.',409);const p=add(r,now,b.nickname);r.revision++;return {token:p.token,snapshot:xSnapshot(r,p)};}
 const p=players(r).find(p=>p.token===b.token);check(p,'방 인증 만료',401);p.lastSeen=now;advanceXRoom(r,now);check(r.players[p.id],'방 인증 만료',401);
 if(b.op==='leave'){remove(r,p);r.revision++;return {left:true};}
 if(b.op==='start'){check(r.host===p.id&&hostAuthorized,'방장 인증이 필요합니다.',403);check(r.phase==='lobby'&&players(r).length>=2,'최소 2인 대기실에서 시작하세요.',409);r.phase='loading';for(const a of players(r))a.ready=false;}
 else if(b.op==='ready'){check(r.phase==='loading'||r.phase==='playing','준비 중인 방이 아닙니다.',409);p.ready=true;if(r.phase==='loading'&&players(r).length>=2&&players(r).every(a=>a.ready)){r.phase='playing';r.debt=0;for(const a of players(r))a.lastInput=now;}}
 else if(b.op==='sync'){if(r.phase==='playing'&&alive(p)&&Number.isSafeInteger(b.seq)&&b.seq>p.seq){p.seq=b.seq;p.lastInput=now;p.keys=Array.isArray(b.keys)?[...new Set(b.keys.filter(k=>keysAllowed.has(k)))]:[];p.state.yaw=clamp(finite(b.yaw,p.state.yaw),-Math.PI*2,Math.PI*2);p.state.pitch=clamp(finite(b.pitch,p.state.pitch),-1.3,1.3);p.jump=!!b.jump;if(Number.isSafeInteger(b.useSeq)&&b.useSeq>p.useAck){p.useAck=b.useSeq;use(r,p);}}}
 else check(b.op==='status','잘못된 요청입니다.');
 r.revision++;return {snapshot:xSnapshot(r,p)};
}
