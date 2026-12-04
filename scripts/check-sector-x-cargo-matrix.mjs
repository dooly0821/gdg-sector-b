import assert from 'node:assert/strict';
import {createSectorX} from '../dist/sector-x-map.js';
import {createXRoom,operateXRoom,advanceXRoom,serializeXRoom} from '../server/sector-x-room.js';
import {X_DT,encodeXMotion} from '../dist/sector-x-motion.js';
import {placeXCargo,takeXCargo,createXCargoStock,releaseXCargo,X_CARGO_HELD,cargoSpawnPools} from '../dist/sector-x-cargo-spawn.js';

const {blocks}=createSectorX(),spawnPose={x:-14,y:0,z:89.95,yaw:0,grounded:true};
{
 const stock=[{id:1,x:-14,y:0,z:94,ready:0},{id:2,x:-14,y:0,z:89,ready:10}];
 takeXCargo(stock[0],1);
 assert(placeXCargo(stock,1,spawnPose,5,blocks));
 assert(Math.hypot(stock[0].x-stock[1].x,stock[0].z-stock[1].z)>=.7,'cooling cargo retains its footprint until it becomes visible');
}
// Make the only original respawn candidate overlap another carried box's
// return location. Restock must pick somewhere other than that reservation.
{
 const candidates=cargoSpawnPools(blocks)[0];
 const stock=createXCargoStock(blocks,15),parcel=stock[0];
 const c=stock.find(p=>p.id!==parcel.id&&p.y===0);
 takeXCargo(c,0);
 c.x=11;c.z=86;
 takeXCargo(parcel,0);
 const baseline=structuredClone(stock);
 delete baseline.find(p=>p.id===c.id).home;
 releaseXCargo(baseline,parcel.id,3,blocks,15,{delivered:true});
 const original=baseline.find(p=>p.id===parcel.id);
 assert(candidates.some(p=>p.x===original.x&&p.z===original.z));
 Object.assign(c.home,{x:original.x,z:original.z});
 releaseXCargo(stock,parcel.id,3,blocks,15,{delivered:true});
 assert(Math.hypot(parcel.x-original.x,parcel.z-original.z)>=3.5,'respawn must respect another box’s return reservation');
 releaseXCargo(stock,c.id,3,blocks,15);
 assert(Math.hypot(parcel.x-c.x,parcel.z-c.z)>=3.5);
}

const floors=[{x:-14,y:0,z:89},{x:11,y:4.5,z:37.5},{x:-39,y:9,z:37.5}];
const bays=[{x:-39,y:0,z:91},{x:11,y:4.5,z:35},{x:-39,y:9,z:35}];
let frames=0,matches=0;
for(const n of [2,3,4])for(const [floor,loc] of floors.entries())for(const seed of [7,53]){
 let now=100000,{room,player:host}=createXRoom('D12B00B2',now,'Host',seed);
 for(let i=1;i<n;i++)operateXRoom(room,{op:'join',nickname:'Peer'+i},now);
 const ids=Object.keys(room.players),p=i=>room.players[ids[i]];
 operateXRoom(room,{op:'start',token:host.token},now,true);
 for(const id of ids)operateXRoom(room,{op:'ready',token:room.players[id].token},now);
 const seqs=ids.map(()=>0),motions=ids.map(()=>0),uses=ids.map(()=>0);
 const position=(a,b)=>Object.assign(a.state,{...b,grounded:true,vx:0,vy:0,vz:0,yaw:Math.PI,pitch:0});
 const tick=(changes={})=>{
  for(let i=0;i<n;i++){
   const c=changes[i]??{},client=p(i);
   if(client.hp<=0){client.lastSeen=now;continue;}
   if(c.use)uses[i]++;
   const f=encodeXMotion(++motions[i],new Set(c.keys??[]),c.yaw??client.state.yaw,.16,!!c.jump,uses[i]);
   operateXRoom(room,{op:'sync',token:client.token,seq:++seqs[i],frames:[f]},now);
   // Simulate a repeat packet carrying the same frame before the next tick.
   if(frames%7===0)operateXRoom(room,{op:'sync',token:client.token,seq:++seqs[i],frames:[f]},now);
   frames++;
  }
  now+=X_DT*1000;advanceXRoom(room,now);
 };
 position(p(0),{x:-14,y:0,z:95});
 tick({0:{use:true,keys:['KeyE','ShiftLeft','KeyW'],yaw:0}});
 assert.equal(p(0).carry,1);
 const hold=room.cargo.find(c=>c.id===1);
 assert.equal(hold.ready,X_CARGO_HELD);
 tick({0:{keys:['ShiftLeft','KeyW','KeyV'],yaw:0}});
 tick({0:{keys:['ShiftLeft','KeyW'],jump:true,yaw:0}});
 // Aim/air-strafe + E while in the air must not lose the parcel.
 tick({0:{keys:['ShiftLeft','KeyW','KeyA','KeyE'],jump:true,use:true,yaw:.7}});
 assert.equal(p(0).carry,1);
 assert.match(p(0).useResult,/바닥/);
 for(let i=0;i<36;i++)tick({0:{keys:['KeyC','KeyA'],yaw:i<18?.7:Math.PI}});
 assert.equal(p(0).carry,1);
 // Restore the serialized Redis-like room between movement and placement.
 room=JSON.parse(serializeXRoom(room));
 position(p(0),loc);
 let mates=Object.fromEntries(ids.slice(1).map((_,i)=>[i+1,{keys:['KeyE']}]));
 tick({0:{use:true,keys:['KeyE','ShiftLeft','KeyW']},...mates});
 assert.equal(p(0).carry,null);
 const dropped=room.cargo.find(c=>c.id===1);
 assert.equal(dropped.y,loc.y);
 assert.equal(room.delivered,0);
 for(let i=1;i<n;i++)position(p(i),dropped);
 mates=Object.fromEntries(ids.slice(1).map((_,i)=>[i+1,{keys:['KeyE'],use:true}]));
 tick(mates);
 assert.equal(ids.map((_,i)=>p(i)).filter(a=>a.carry===1).length,1);
 const carrier=ids.findIndex((_,i)=>p(i).carry===1);
 position(p(carrier),bays[floor]);
 position(p(0),bays[floor]);p(0).hp=0;
 tick({[carrier]:{use:true,keys:['KeyE']}});
 assert.match(p(carrier).useResult,/팀원 구조/);
 assert.equal(room.delivered,0);
 for(let i=0;i<79;i++)tick({[carrier]:{keys:['KeyE']}});
 assert.equal(p(0).hp,50);
 assert.equal(p(carrier).carry,1);
 tick({[carrier]:{use:true,keys:['KeyE']}});
 assert.equal(room.delivered,1);
 assert.equal(room.cargo.length,9);
 assert.notEqual(room.cargo.find(c=>c.id===1).ready,X_CARGO_HELD);
 assert.equal(new Set(room.cargo.map(c=>c.id)).size,9);
 matches++;
}
console.log(`PASS three-floor 2/3/4-player matrix: ${matches} sessions, ${frames} motion frames, sprint/slide/air steering+E, Redis-shaped restore, simultaneous pickup, revive priority and delivery`);
