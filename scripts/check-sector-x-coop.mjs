import assert from 'node:assert/strict';
import {createXRoom,operateXRoom,advanceXRoom,xSnapshot} from '../server/sector-x-room.js';
import {buildAttack} from '../dist/sector-x-encounter.js';
const initial=100000;
for(const n of [2,3,4]){
 const {room:r,player:h}=createXRoom('AABBCCDD',initial,'HOST',123),tokens=[h.token];
 for(let i=1;i<n;i++)tokens.push(operateXRoom(r,{op:'join',nickname:'P'+i},initial).token);
 assert.throws(()=>operateXRoom(r,{op:'start',token:tokens[1]},initial,true),{status:403});
 assert.throws(()=>operateXRoom(r,{op:'start',token:h.token},initial,false),{status:403});
 operateXRoom(r,{op:'start',token:h.token},initial,true);
 for(const token of tokens)operateXRoom(r,{op:'ready',token},initial);
 assert.equal(r.phase,'playing');assert.equal(Object.keys(r.players).length,n);
 const list=Object.values(r.players);
 for(const p of list){p.state.x=-14;p.state.z=94;p.state.y=0;}
 for(const p of list)operateXRoom(r,{op:'sync',token:p.token,seq:1,useSeq:1,keys:[]},initial);
 assert.equal(list.filter(p=>p.carry===1).length,1,'one cargo pickup');
 const carrier=list.find(p=>p.carry===1);carrier.state.x=-39;carrier.state.z=91;
 operateXRoom(r,{op:'sync',token:carrier.token,seq:2,useSeq:2,keys:[]},initial);
 operateXRoom(r,{op:'sync',token:carrier.token,seq:2,useSeq:2,keys:[]},initial);
 assert.equal(r.delivered,1,'duplicate delivery');
 r.delivered=20;r.encounter.phase=0;r.encounter.time=10;r.encounter.next=100;
 r.encounter.attack={...buildAttack({x:-14,y:0,z:83},0,1,6,false,123),id:1,stage:'warn',start:6,warn:4,active:4.2,recover:4,progress:0,zones:[{id:1,name:'test',floor:0,floorIndex:0,active:4.2,angle:0}]};r.encounter.seq=1;
 for(const p of list){p.state.x=-14;p.state.z=65;p.state.y=0;p.state.grounded=true;}
 advanceXRoom(r,initial+100);
 assert.ok(list.every(p=>p.hp===70),'each player independently hit');
 const rev=r.revision;const snap=xSnapshot(r,h);assert.equal(snap.players.length,n);assert.ok(snap.players.every(p=>!('token'in p)));assert.equal(snap.self.hp,70);
 advanceXRoom(r,initial+200);assert.ok(list.every(p=>p.hp===70),'no repeated attack');
 r.delivered=50;advanceXRoom(r,initial+300);assert.equal(r.evolution.active,true);assert.equal(r.encounter.attack,null);
 const before=list[0].state.yaw;operateXRoom(r,{op:'sync',token:h.token,seq:99,keys:['KeyW'],yaw:before,pitch:0},initial+300);operateXRoom(r,{op:'sync',token:h.token,seq:98,keys:[],yaw:2},initial+300);assert.equal(h.state.yaw,before);
 advanceXRoom(r,initial+1000);assert.deepEqual(h.keys,[],'stale input release');
 r.phase='lobby';operateXRoom(r,{op:'leave',token:h.token},initial+1000);assert.notEqual(r.host,h.id);assert.throws(()=>operateXRoom(r,{op:'start',token:h.token},initial+1000,true),{status:401});
}
console.log('PASS Sector X 2/3/4: authorization, ready barrier, cargo idempotency, individual hits, evolution, stale input, host migration');

import {encodeXMotion} from '../dist/sector-x-motion.js';
import {serializeXRoom} from '../server/sector-x-room.js';
{const {room:r,player:h}=createXRoom('11223344',initial,'HOST',42),g=operateXRoom(r,{op:'join',nickname:'GUEST'},initial);operateXRoom(r,{op:'start',token:h.token},initial,true);operateXRoom(r,{op:'ready',token:h.token},initial);operateXRoom(r,{op:'ready',token:g.token},initial);const frames=Array.from({length:6},(_,i)=>encodeXMotion(i+1,new Set(['KeyW']),0,0,false));operateXRoom(r,{op:'sync',token:h.token,seq:1,frames},initial+100);assert.equal(h.frameAck,6);assert.equal(h.frameAccepted,6);assert.ok(h.state.z<95);const z=h.state.z;operateXRoom(r,{op:'sync',token:h.token,seq:1,frames},initial+100);assert.equal(h.state.z,z);operateXRoom(r,{op:'sync',token:h.token,seq:2,frames:[],stop:true,fence:9},initial+100);assert.equal(h.frameAck,9);assert.equal(h.pending.length,0);assert.equal(h.keys.length,0);r.delivered=20;advanceXRoom(r,initial+200);assert.equal(r.bossForm,1);const copy=JSON.parse(serializeXRoom(r));assert.ok(Array.isArray(copy.motion1.root));advanceXRoom(copy,initial+300);assert.equal(xSnapshot(copy,copy.players[h.id]).bossPose.bones.length,80);}
console.log('PASS Sector X motion ACK, stop fence, boss pose persistence');

// Floor-specific hit, protected late warnings, revive timing and total failure.
{const {room:r,player:h}=createXRoom('A1B2C3D4',initial,'HOST',19);const g=operateXRoom(r,{op:'join',nickname:'GUEST'},initial);const p=r.players[g.snapshot.you];operateXRoom(r,{op:'start',token:h.token},initial,true);for(const t of [h.token,p.token])operateXRoom(r,{op:'ready',token:t},initial);h.hp=0;h.state.x=p.state.x;h.state.z=p.state.z;p.keys=['KeyE'];p.lastInput=initial;for(let i=1;i<=110;i++){p.lastInput=initial+i*17;advanceXRoom(r,initial+i*17);}assert.equal(h.hp,50);assert.ok(h.hitGrace>0);h.hp=0;p.hp=0;advanceXRoom(r,initial+1900);assert.equal(r.phase,'failed');}
{const {room:r,player:h}=createXRoom('A2B3C4D5',initial,'HOST',19);const g=operateXRoom(r,{op:'join',nickname:'GUEST'},initial);const p=r.players[g.snapshot.you];operateXRoom(r,{op:'start',token:h.token},initial,true);for(const t of [h.token,p.token])operateXRoom(r,{op:'ready',token:t},initial);r.delivered=20;r.encounter.phase=0;r.encounter.time=10;r.encounter.next=100;r.encounter.seq=1;r.encounter.attack={...buildAttack({x:-14,y:0,z:83},0,1,6,false,123),id:1,stage:'warn',start:6,warn:4,active:4.2,recover:4,progress:0,zones:[{id:1,name:'test',floor:0,floorIndex:0,active:4.2,angle:0}]};for(const a of [h,p]){a.state.x=-14;a.state.z=65;a.state.y=0;a.state.grounded=true;a.motionMode=true;}h.warnAck=1;h.warnFloorMask=1;advanceXRoom(r,initial+100);assert.equal(h.hp,70);assert.equal(p.hp,100,'late warning protected');r.delivered=70;advanceXRoom(r,initial+200);assert.equal(r.phase,'complete');assert.equal(r.encounter.attack,null);}
console.log('PASS Sector X revive, terminal state, late warning safety and completion');

import {BOSS_CELLS} from '../dist/sector-x-boss-cells.js';
import {buildXBodyIndex,queryXBody} from '../dist/sector-x-body-index.js';
import {newBossMotion,awakenBoss,updateBossMotion,updateAwakenedMotion} from '../dist/sector-x-boss.js';
import {nearbyBodyCells} from '../dist/sector-x-body.js';
for(const form of [1,2]){const m=newBossMotion();awakenBoss(m);for(let i=0;i<400;i++)(form===1?updateBossMotion: updateAwakenedMotion)(m,1/60,[{id:'a',x:-14,y:0,z:83}],form===1?20:50,null);const index=buildXBodyIndex(BOSS_CELLS[form-1],m);assert.ok(index);for(const y of [0,4.5,9])for(const x of [-40,-24,-14,-4,11])for(const z of [35,55,63,75,91]){const p={x,y,z,bodyHeight:1.7};const expected=nearbyBodyCells(BOSS_CELLS[form-1],{...m,bones:m.contactBones},p),actual=queryXBody(index,p);for(const b of expected)assert.ok(actual.some(a=>a.every((v,i)=>v===b[i])),'spatial index must preserve original nearby proxy');}}
console.log('PASS indexed GLB body cells preserve original collision candidates across 150 sampled locations');

{const {room:r,player:h}=createXRoom('CAFEBABE',initial,'HOST',22);const g=operateXRoom(r,{op:'join',nickname:'GUEST'},initial);operateXRoom(r,{op:'start',token:h.token},initial,true);for(const t of [h.token,g.token])operateXRoom(r,{op:'ready',token:t},initial);h.state.x=-14;h.state.z=94;const f=encodeXMotion(1,new Set(),0,0,false,1);let snap=operateXRoom(r,{op:'sync',token:h.token,seq:1,frames:[f]},initial+17).snapshot;assert.equal(snap.useAck,1);assert.equal(snap.useResult,'화물 집기 완료');assert.equal(snap.self.carry,1);const pending=encodeXMotion(2,new Set(),0,0,false,2);operateXRoom(r,{op:'sync',token:h.token,seq:2,frames:[pending]},initial+17);snap=operateXRoom(r,{op:'sync',token:h.token,seq:3,frames:[],stop:true,fence:2},initial+17).snapshot;assert.equal(snap.useAck,2);assert.equal(snap.useResult,'입력 해제 · 작업 취소');assert.equal(snap.queuedFrames,0);assert.equal(snap.self.carry,1);}
console.log('PASS interaction acknowledgment and explicit cancellation');

import {X_REVIVE_SECONDS} from '../dist/sector-x-motion.js';
assert.equal(X_REVIVE_SECONDS,1.3);
for(const count of [2,3,4]){const {room:r,player:h}=createXRoom('BAADF00D',initial,'HOST',88);for(let i=1;i<count;i++)operateXRoom(r,{op:'join',nickname:'P'+i},initial);const ps=Object.values(r.players),p=ps[1];operateXRoom(r,{op:'start',token:h.token},initial,true);for(const a of ps)operateXRoom(r,{op:'ready',token:a.token},initial);h.hp=0;h.state.x=p.state.x;h.state.z=p.state.z;let t=0;const step=(n,held)=>{for(let i=0;i<n;i++){t++;p.keys=held?['KeyE']:[];p.lastInput=initial+t*1000/60;advanceXRoom(r,initial+t*1000/60);}};step(40,true);assert.equal(h.hp,0);step(1,false);assert.equal(h.revive,0);step(77,true);assert.equal(h.hp,0);step(1,true);assert.equal(h.hp,50);assert.equal(h.revive,0);assert.ok(h.hitGrace>0);}
console.log('PASS 2/3/4 players: revive at exactly 78 continuous 60Hz ticks, release resets progress');
