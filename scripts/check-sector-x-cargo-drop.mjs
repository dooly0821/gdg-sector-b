import assert from 'node:assert/strict';
import {createSectorX} from '../dist/sector-x-map.js';
import {createXCargoStock,xCargoTarget,takeXCargo,placeXCargo,releaseXCargo,X_CARGO_HELD} from '../dist/sector-x-cargo-spawn.js';
import {cargoWaypoints} from '../dist/sector-x-cargo-nav.js';
import {createXRoom,operateXRoom,serializeXRoom} from '../server/sector-x-room.js';

const {blocks}=createSectorX(),seed=12;
const stock=createXCargoStock(blocks,seed),c=stock[0],start={...c,yaw:0,grounded:true};
const n=stock.length;
assert.equal(xCargoTarget(stock,start,0),c);
takeXCargo(c,0);
assert.equal(c.ready,X_CARGO_HELD);
assert(!cargoWaypoints(start,stock,30).some(p=>p.id===c.id));
assert.equal(placeXCargo(stock,c.id,{...start,grounded:false},30,blocks),false);
for(const p of [{x:-14,y:0,z:89},{x:11,y:4.5,z:37.5},{x:-39,y:9,z:37.5}]){
 const pose={...p,yaw:Math.PI,grounded:true};
 assert.equal(placeXCargo(stock,c.id,pose,30,blocks),true,JSON.stringify(pose));
 assert.equal(c.y,p.y);
 assert.equal(xCargoTarget(stock,pose,30),c);
 assert(cargoWaypoints(pose,stock,30).some(p=>p.id===c.id&&p.available&&p.y===p.floor*4.5-4.5));
 takeXCargo(c,30);
}
releaseXCargo(stock,c.id,32,blocks,seed,{delivered:true});
assert.equal(stock.length,n);assert.equal(c.y,start.y);assert.equal(c.ready,10);assert.equal(c.home,undefined);

const now=100000;
for(const size of [2,3,4]){
 let {room}=createXRoom('DROPTEST',now,'Host',seed);
 const host=room.host;
 for(let i=1;i<size;i++)operateXRoom(room,{op:'join',nickname:'Peer'+i},now);
 let ps=Object.values(room.players),[a,b]=ps;
 operateXRoom(room,{op:'start',token:a.token},now,true);
 for(const p of ps)operateXRoom(room,{op:'ready',token:p.token},now);
 const pos=(p,x,y,z,grounded=true)=>Object.assign(p.state,{x,y,z,grounded});
 const use=(p,seq)=>operateXRoom(room,{op:'sync',token:p.token,seq,useSeq:seq,keys:[],yaw:Math.PI},now).snapshot;
 pos(a,-14,0,95);
 assert.equal(use(a,1).self.carry,1);
 assert(!('home' in use(a,1).cargo[0]));
 // Restoring a serverless room from Redis preserves the reserved parcel.
 room=JSON.parse(serializeXRoom(room));ps=Object.values(room.players);[a,b]=ps;
 pos(a,-14,0,89,false);assert.equal(use(a,2).self.carry,1);
 a.state.grounded=true;
 pos(b,-14,0,89);b.hp=0;
 assert.match(use(a,3).useResult,/팀원 구조/);assert.equal(a.carry,1);
 b.hp=100;
 assert.equal(use(a,4).useResult,'화물 내려놓기 완료');
 assert.equal(a.carry,null);assert.equal(room.delivered,0);
 assert.equal(use(a,4).self.carry,null,'replayed drop cannot pick the cargo back up');
 assert.equal(room.cargo.length,n);
 const item=room.cargo.find(c=>c.id===1);
 for(const p of ps.slice(1)){pos(p,item.x,item.y,item.z);use(p,1);}
 assert.equal(ps.filter(p=>p.carry===1).length,1);
 const carrier=ps.find(p=>p.carry===1);
 pos(carrier,-39,0,91);
 assert.match(use(carrier,2).useResult,/배송 완료/);assert.equal(room.delivered,1);
 use(carrier,2);assert.equal(room.delivered,1,'duplicate delivery blocked');
 room.elapsed=15;pos(a,item.x,item.y,item.z);
 assert.equal(use(a,5).self.carry,1);
 operateXRoom(room,{op:'leave',token:a.token},now);
 assert.notEqual(room.host,host);assert.equal(item.ready,room.elapsed);assert.equal(item.home,undefined);
}
console.log('PASS single shared cargo rules and 2/3/4 player cargo lifecycle, three floors, E priority, reload, idempotency, and recovery');
