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
