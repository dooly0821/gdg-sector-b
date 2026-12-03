import assert from 'node:assert/strict';
import {expiredXInputEdges} from '../dist/sector-x-motion.js';
import {createXRoom,operateXRoom,advanceXRoom} from '../server/sector-x-room.js';
const start=100000,anchor={x:-14,z:87};
function fixture(){
 const {room,player}=createXRoom('WARNACK1',start,'Host',1729);
 const guest=operateXRoom(room,{op:'join',nickname:'Guest'},start);
 operateXRoom(room,{op:'start',token:player.token},start,true);
 for(const t of [player.token,guest.token])operateXRoom(room,{op:'ready',token:t},start);
 room.delivered=20;
 const zone={id:3,name:'테스트 낙하',floorIndex:0,floor:0,x:anchor.x,z:anchor.z,angle:0,active:.85};
 Object.assign(room.encounter,{phase:0,seq:3,time:10.30,next:100,attack:{...zone,zones:[zone],stage:'warn',start:7,warn:4,active:.85,recover:4,progress:0,warningProgress:.825}});
 Object.assign(player.state,{...anchor,y:0,grounded:true});
 return {room,player};
}
const sync=(r,p,seq,offset,notice=3)=>operateXRoom(r,{op:'sync',token:p.token,seq,frames:[],observedAttack:notice},start+offset,true);
function advance(r){for(const t of [300,500,700,900,1100])advanceXRoom(r,start+t);}
{
 const {room:r,player:p}=fixture();sync(r,p,1,0);
 advance(r);assert.equal(p.hits,1,'early warning on targeted floor should still permit damage');
}
{
 const {room:r,player:p}=fixture();p.state.y=4.5;
 sync(r,p,1,0); // Only the muted off-floor warning is initially visible.
 advanceXRoom(r,start+200);
 Object.assign(p.state,{...anchor,y:0,grounded:true});
 sync(r,p,2,200); // Arrives on the target floor after the fair warning cutoff.
 advance(r);assert.equal(p.hits,0,'acknowledging on a safe floor must not grant damage on another floor');
}
{
 const {room:r,player:p}=fixture();
 sync(r,p,1,200); // Before advancing r, warning looks 0.70s away; on arrival it is 0.50s.
 advance(r);assert.equal(p.hits,0,'arrival inside the last 650ms must not match an older room clock');
}
for(const identicalPurge of [false,true]){
 const {room:r,player:p}=fixture(),a=r.encounter.attack;
 a.zones=Array.from({length:3},(_,f)=>({...a.zones[0],id:identicalPurge?6:3,floor:f*4.5,floorIndex:f}));
 sync(r,p,1,0);
 advanceXRoom(r,start+200);
 Object.assign(p.state,{...anchor,y:4.5,grounded:true});
 sync(r,p,2,200);
 advance(r);
 assert.equal(p.hits,identicalPurge?1:0,'the global purge is one warning; distinct per-floor zones are not');
 if(identicalPurge)assert.equal(p.hp,0);
}
console.log('PASS warning eligibility: same-floor early ACK, other-floor ingress, stale clock inside final 650 ms and continuous global purge');
// With a pending E from t=0, fresh jump and slide presses must not revive E.
assert.deepEqual(expiredXInputEdges({use:0,jump:210,slide:190},225),{use:true,jump:false,slide:false});
assert.deepEqual(expiredXInputEdges({use:200,jump:0,slide:4},225),{use:false,jump:true,slide:true});
console.log('PASS independent co-op E/Space/V expiration during prediction hold');
