import assert from 'node:assert/strict';
import {createXRoom,operateXRoom,advanceXRoom,xSnapshot,serializeXRoom} from '../server/sector-x-room.js';
import {XCoopClient} from '../dist/sector-x-coop-client.js';
import {encodeXMotion,decodeXMotion,stepXMotion,X_PREDICTION_LIMIT} from '../dist/sector-x-motion.js';
import {createSectorX,createXLockerState} from '../dist/sector-x-map.js';
const initial=100000,world=createSectorX();
for(const n of [2,3,4]){
 const {room:r,player:h}=createXRoom('DEAD1234',initial,'HOST',17);
 for(let i=1;i<n;i++)operateXRoom(r,{op:'join',nickname:'P'+i},initial);
 const ps=Object.values(r.players);operateXRoom(r,{op:'start',token:h.token},initial,true);
 for(const p of ps)operateXRoom(r,{op:'ready',token:p.token},initial);
 const cs=ps.map(p=>new XCoopClient(r.code,p.token,'',xSnapshot(r,p)));
 const refs=ps.map(p=>({state:{...p.state},p:{hp:100,impact:null},lockers:createXLockerState()}));
 for(let i=0;i<n;i++){
  const c=cs[i],q=refs[i];for(let j=0;j<X_PREDICTION_LIMIT;j++){const held=new Set(['KeyW','ShiftLeft',...(j>12?['KeyC','Space']:[]),...(j===12?['KeyV']:[])]);const f=c.addFrame(held,0,0,j===13,false);assert.ok(f);stepXMotion(q.state,q.p,f,world.blocks,q.lockers);}
  assert.equal(c.addFrame(new Set(['KeyW']),0,0,false,false),null);assert.equal(c.frames.length,X_PREDICTION_LIMIT);assert.equal(c.stopFence,null);assert.equal(c.holdCount,1);
 }
 // Simulate prolonged response loss before any of the queued inputs reach the room.
 for(const c of cs)c.lastReceived=performance.now()-1200;
 for(let t=1;t<=75;t++)advanceXRoom(r,initial+t*1000/60);
 for(const c of cs){assert.equal(c.addFrame(new Set(['KeyW']),0,0,false,false),null);assert.equal(c.frames.length,X_PREDICTION_LIMIT);assert.equal(c.stopFence,null);}
 const arrival=initial+1250;for(let i=0;i<n;i++){const p=ps[i],c=cs[i];operateXRoom(r,{op:'sync',token:p.token,seq:1,frames:c.frames},arrival);}
 for(let t=1;t<=30;t++)advanceXRoom(r,arrival+t*1000/60);
 for(let i=0;i<n;i++){const p=ps[i],c=cs[i],q=refs[i];assert.equal(p.frameAck,X_PREDICTION_LIMIT);for(const k of ['x','y','z','vx','vy','vz','bodyHeight'])assert.ok(Math.abs(p.state[k]-q.state[k])<1e-8,k);c.accept(xSnapshot(r,p),180);assert.equal(c.frames.length,0);assert.equal(c.stopFence,null);}
 const copy=JSON.parse(serializeXRoom(r));assert.equal(Object.keys(copy.players).length,n);
}
console.log('PASS Sector X: 2/3/4 players, bounded prediction, 1.25s outage, no lost accepted motion, exact replay after recovery');
