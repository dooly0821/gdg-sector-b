import assert from 'node:assert/strict';
import * as motion from '../dist/movement.js';
import * as map from '../dist/sector-x-map.js';
const run=function run(motion,map){
 const scene=map.createSectorX(),dt=1/120, newS=(x,y,z,yaw=0)=>({x,y,z,yaw,pitch:0,vx:0,vy:0,vz:0,bodyHeight:1.7,elapsed:0,steps:0,grounded:true,carried:-1});
 const advance=(s,k,n,states)=>{const keys=new Set(k);for(let i=0;i<n;i++){map.advanceXLockers(states,dt,[s]);motion.move(s,keys,scene.blocks,dt,false,()=>0,map.xDoorBlocks(states,s));}return s;};
 const stairs=map.X_FLIGHTS.map(f=>{const states=map.createXLockerState(),dir=Math.sign(f.end-f.start),s=newS(f.x,f.base,f.start-dir*.9,dir===1?Math.PI:0);let reached=false;
 for(let i=0;i<500;i++){advance(s,["KeyW"],1,states);if(s.y>=f.base+4.49&&dir*(s.z-f.end)>.65){reached=true;break;}}
 const arrival=[s.x,s.y,s.z].map(v=>+v.toFixed(2));advance(s,[],40,states);s.yaw=f.x<0?Math.PI/2:-Math.PI/2;advance(s,["KeyW"],150,states);const deck=(f.x<0?s.x<-35:s.x>7)&&Math.abs(s.y-f.base-4.5)<.05;
 const down=newS(f.x,f.base+4.5,f.end+dir*.9,dir===1?0:Math.PI);let descent=false;for(let i=0;i<500;i++){advance(down,["KeyW"],1,states);if(Math.abs(down.y-f.base)<.06&&dir*(f.start-down.z)>.65){descent=true;break;}}
 return {id:f.id,reached,deck,descent,arrival,down:[down.x,down.y,down.z].map(v=>+v.toFixed(2))};});
 let lockerPass=0,shelfPass=0;
 for(const l of map.X_LOCKERS){const states=map.createXLockerState(),s=newS(l.x,l.y,l.z-2,Math.PI);map.useXLocker(s,states);advance(s,[],80,states);advance(s,["KeyW"],62,states);map.useXLocker(s,states);advance(s,[],85,states);if(map.xLockerHidden(s,states)?.id===l.id)lockerPass++;}
 for(const l of map.X_SHELTERS){const states=map.createXLockerState(),s=newS(l.x,l.y,l.z-1.7,Math.PI);advance(s,["KeyC","KeyW"],90,states);if(map.xShelfHidden(s,scene.blocks))shelfPass++;}
 return {parts:scene.parts.length,blocks:scene.blocks.length,stairs,lockerPass,shelfPass};
};
const result=run(motion,map);
console.log(JSON.stringify(result,null,2));
assert.equal(result.stairs.filter(s=>s.reached&&s.deck&&s.descent).length,8);
assert.equal(result.lockerPass,30);assert.equal(result.shelfPass,24);
console.log('PASS: Sector X stairs, landings, locker entries, crouch refuges');
