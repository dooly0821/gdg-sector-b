import assert from 'node:assert/strict';
import {createSectorX,X_BAYS,xDeliveryTarget} from '../dist/sector-x-map.js';
import {X_DT} from '../dist/sector-x-motion.js';
import {newEncounter,stepEncounter,attackVisual,floorWarning,dodgeTip,attackHit,comboFollowUpBlocked} from '../dist/sector-x-encounter.js';
import {createXRoom,operateXRoom,advanceXRoom,xSnapshot} from '../server/sector-x-room.js';
const seed=1729,steps=(n=>Math.ceil(n/X_DT)),seedEncounter=()=>Object.assign(newEncounter(seed),{hardcore:true,balanceV2:true,phase:0,seq:2,next:0});
const inArena={x:-14,y:0,z:87,grounded:true,bodyHeight:1.7};
const s=seedEncounter();stepEncounter(s,X_DT,inArena,20);
const a=s.attack;
assert.equal(a.comboBeat,1);assert.equal(a.id,4);assert.equal(s.seq,3);
assert.equal(attackVisual(s).info[1],1);assert.equal(floorWarning(s,0).danger,true);
assert(floorWarning(s,0).text.includes('엇박 1/2'));assert(dodgeTip(s,0).text.includes('앉'));
for(const f of [1,2]){
 assert(!floorWarning(s,f).danger);assert.equal(attackVisual(s).info[f*4+1],3);
 assert(!attackHit(a,{...inArena,y:f*4.5},0,1));
}
assert(!attackHit(a,{...inArena,bodyHeight:1},.05,.10),'grounded crouch can pass the sweep');
assert(attackHit(a,inArena,.05,.10),'standing inside the sweep is hit');
for(const f of [1,2]){
 const e=seedEncounter();stepEncounter(e,X_DT,{...inArena,y:f*4.5},20);assert.equal(e.attack.comboBeat,undefined);
}
for(const delivered of [35,50,60]){
 const e=seedEncounter();stepEncounter(e,X_DT,inArena,delivered);assert.equal(e.attack.comboBeat,undefined);
}
const world=createSectorX();
const posClear=(x,z)=>!world.blocks.some(b=>b[4]<1.7&&b[5]>.02&&x+.26>b[0]&&x-.26<b[2]&&z+.26>b[1]&&z-.26<b[3]);
// Check one wide, grounded west exit from the actual projected arena.
for(let z=86;z<=92;z+=.25){
 for(let x=-10;x>=-26;x-=.25)assert(posClear(x,z),'ground exit is blocked at '+x+','+z);
 for(let i=1;i<=100;i++)assert(!attackHit(a,{...inArena,x:-26,z},(i-1)/100,i/100),'west escape is outside the entire sweep');
}
let hits=0;const impacts=[];
for(let i=0;i<steps(8);i++){
 s.hitGrace=Math.max(0,s.hitGrace-X_DT);
 stepEncounter(s,X_DT,inArena,20);
 if(s.hits!==hits){hits=s.hits;impacts.push(s.time);}
 if(s.attack?.comboBeat===2)break;
}
assert.equal(impacts.length,1);
const follow=s.attack;
assert.equal(follow.comboBeat,2);assert.equal(follow.id,3);assert.equal(s.seq,4);
assert(floorWarning(s,0).text.includes('엇박 2/2'));assert(dodgeTip(s,0).text.includes('원 밖'));
assert.equal(follow.x,-14);assert.equal(follow.z,87);assert(follow.start+follow.warn-impacts[0]>=3.1);
assert.equal(comboFollowUpBlocked(follow,s),true);
for(let i=0;i<steps(5);i++)stepEncounter(s,X_DT,{...inArena,x:-24},20);
assert.equal(s.hits,1,'ground exit avoids all follow-up circles');
assert.equal(s.attack.stage,'recover');
assert.equal(s.attack.recover,3.8);
const roomClock=100_000;
const {room,player:host}=createXRoom('GROUND22',roomClock,'host',seed);
operateXRoom(room,{op:'join',nickname:'guest'},roomClock,true);
operateXRoom(room,{op:'start',token:host.token},roomClock,true);
for(const p of Object.values(room.players))operateXRoom(room,{op:'ready',token:p.token},roomClock,true);
room.delivered=20;room.encounter=seedEncounter();
for(const p of Object.values(room.players))Object.assign(p.state,inArena);
const local=seedEncounter();
let wall=roomClock,firstServerWarn=null,secondServerWarn=null;
for(let i=1;i<=steps(13);i++){
 wall=roomClock+i*X_DT*1000;
 stepEncounter(local,X_DT,{...inArena,hidden:true},20);
 // Server authoritatively applies damage to each player and holds it if no
 // warning was acknowledged. Deliberately only ACK the first visible beat.
 operateXRoom(room,{op:'sync',token:host.token,seq:i,frames:[],observedAttack:firstServerWarn!==null?3:0},wall,true);
 const snap=xSnapshot(room,host);
 if(snap.attack?.comboBeat===1)firstServerWarn=snap.attack;
 if(snap.attack?.comboBeat===2)secondServerWarn=snap.attack;
 if(i>2&&snap.attack?.comboBeat&&local.attack?.comboBeat===snap.attack.comboBeat){
  assert.deepEqual([snap.attack.id,snap.attack.x,snap.attack.z,snap.attack.angle,snap.attack.warn],[local.attack.id,local.attack.x,local.attack.z,local.attack.angle,local.attack.warn]);
 }
}
assert(firstServerWarn&&secondServerWarn);assert.equal(host.hits,1,'unacknowledged second warning cannot damage this coop client');
assert(host.hp>60&&host.lastHit.includes('엇박 1/2'));
for(const y of [0,4.5,9])assert.equal(X_BAYS.filter(b=>b.y===y&&xDeliveryTarget(b)===b).length,4);
console.log('PASS first form combo, projected warnings, grounded escape, shared sequence, hit grace, coop warning ACK and 12 unchanged optional bays');
