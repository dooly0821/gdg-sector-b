import assert from 'node:assert/strict';
import {createXRoom,operateXRoom,advanceXRoom,serializeXRoom} from '../server/sector-x-room.js';
import {createSectorX,createXLockerState} from '../dist/sector-x-map.js';
import {encodeXMotion,decodeXMotion,stepXMotion,X_MAX_QUEUE} from '../dist/sector-x-motion.js';
import {guardedLookDelta,newLookGuard,renderPosition,shiftPrevious} from '../dist/frame-pacing.js';
const world=createSectorX(),initial=100000;let checks=0;
const near=(a,b,limit=1e-8)=>{checks++;assert.ok(Math.abs(a-b)<=limit,`${a} != ${b}`);};
for(const n of [2,3,4]){
 const {room:r,player:h}=createXRoom('AABB1122',initial,'HOST',19);for(let i=1;i<n;i++)operateXRoom(r,{op:'join',nickname:'P'+i},initial);const ps=Object.values(r.players);operateXRoom(r,{op:'start',token:h.token},initial,true);for(const p of ps)operateXRoom(r,{op:'ready',token:p.token},initial);
 const refs=ps.map(p=>({s:{...p.state},p:{hp:100,impact:null},history:[{...p.state}],lockers:createXLockerState()})),inputs=ps.map(()=>[]),seq=ps.map(()=>0);
 for(let t=1;t<=72000;t++){const now=initial+t*1000/60;for(let i=0;i<n;i++){const phase=t%180,held=new Set(['KeyW','ShiftLeft',...(phase>=35&&phase<110?['KeyC','Space']:[]),...(phase>=25&&phase<30?['KeyV']:[]),...(phase>=110&&phase<135?['KeyD']:[])]),yaw=(Math.floor(t/180)*Math.PI+i*.13)%(Math.PI*2),f=encodeXMotion(t,held,yaw,0,phase===36||phase===26);inputs[i].push(f);const q=refs[i];stepXMotion(q.s,q.p,decodeXMotion(f),world.blocks,q.lockers);q.history.push({...q.s});}
  for(let i=0;i<n;i++)if(t%6===i){const p=ps[i];operateXRoom(r,{op:'sync',token:p.token,seq:++seq[i],frames:inputs[i].slice(p.frameAccepted)},now);}
  for(let i=0;i<n;i++){const p=ps[i],q=refs[i].history[p.frameAck];for(const k of ['x','y','z','vx','vy','vz','bodyHeight'])near(p.state[k],q[k]);assert.ok(p.pending.length<=X_MAX_QUEUE);}
 }
}
// Backpressure must NOT drop already accepted input or advance its ACK.
{const {room:r,player:h}=createXRoom('AAFF1122',initial,'HOST',19),g=operateXRoom(r,{op:'join',nickname:'GUEST'},initial);operateXRoom(r,{op:'start',token:h.token},initial,true);for(const t of [h.token,g.token])operateXRoom(r,{op:'ready',token:t},initial);const frames=Array.from({length:48},(_,i)=>encodeXMotion(i+1,new Set(['KeyW']),0,0,false));operateXRoom(r,{op:'sync',token:h.token,seq:1,frames},initial);assert.equal(h.frameAccepted,36);assert.equal(h.frameAck,0);assert.equal(h.pending[0][0],1);assert.equal(h.pending.at(-1)[0],36);advanceXRoom(r,initial+100);assert.equal(h.frameAck,6);operateXRoom(r,{op:'sync',token:h.token,seq:2,frames:frames.slice(36)},initial+100);assert.equal(h.frameAccepted,42);assert.equal(h.pending[0][0],7);const copy=JSON.parse(serializeXRoom(r));assert.equal(copy.players[h.id].frameAck,6);assert.equal(copy.players[h.id].pending.length,36);}
// Preserve interpolation across a no-op or a small position correction.
{const prev=[0,0,0],before=[.1,.1,.1],after=[.12,.1,.08],s={x:after[0],y:after[1],z:after[2]};const a=renderPosition(s,shiftPrevious(prev,before,after),.5);near(a[0],.07);near(a[1],.05);near(a[2],.03);const g=newLookGuard();assert.deepEqual(guardedLookDelta(g,1200,0,1,400,200,200),[0,0]);assert.notDeepEqual(guardedLookDelta(g,10,8,1,410,409,400),[0,0]);}
console.log('PASS Sector X 20-minute simulated sprint/bhop/crouch/slide/turn ACK parity and backpressure',checks);
