import assert from 'node:assert/strict';
import {createScene,newShift,step,canUse,randomCargo,parcelPositions,interact,CONFIG} from '../dist/mission.js';
import {docksFor,ADDITIONAL_DOCKS} from '../dist/dispatch-bays.js';
import {lockersFor,lockerTarget,lockerDoorBlocks,useLocker,advanceLockers,insideLocker} from '../dist/lockers.js';
import {LOW_SHELTERS,EXTRA_LOCKER_POINTS,shelfRefuge} from '../dist/low-shelters.js';
import {indexBlocks,freeAt} from '../dist/haunt-navigation.js';
import {worldBounds} from '../dist/movement.js';
import {createRoom,operateRoom,snapshot} from '../server/room-core.js';
import {COOP_POOLS} from '../dist/coop-cargo.js';
import {EXTENSION_CARGO} from '../dist/map-layout.js';
import {updateHaunt,teamDifficulty} from '../dist/haunt.js';
const dt=1/60;
for(const level of ['easy','normal','hard','hell']){
 const profile={difficultyLevel:level,layoutRevision:4},[old]=createScene(level,3),[w]=createScene(level,4),blocks=w.blocks.concat(worldBounds),base=old.blocks.concat(worldBounds),wide=level==='hard'||level==='hell';
 assert.equal(docksFor(profile).length,wide?8:6);assert.equal(lockersFor(profile).length,lockersFor(level).length+6);
 const cargo=[...COOP_POOLS.flat(),...EXTENSION_CARGO,...Array.from({length:100},()=>randomCargo(Math.random,30,level)).flat()];
 for(const [x,y,z] of ADDITIONAL_DOCKS){
  assert(!base.some(b=>b[0]<x+1.85&&b[2]>x-1.85&&b[1]<z+1.25&&b[3]>z-1.25&&b[4]<2.15&&b[5]>.03),'bay geometry '+[x,z]);
  assert(!cargo.some(p=>Math.abs(p.pos[0]-x)<1.6&&Math.abs(p.pos[2]-z)<1.2&&p.pos[1]<1.5),'bay cargo clash');
  const bay=docksFor(profile).findIndex(p=>p[0]===x&&p[2]===z),s={...newShift(),...profile,x,y:0,z:z+1.55,yaw:0,pitch:-.35,bodyHeight:1.7,states:['CARRIED'],cargo:[{id:'QA',pos:[x,0,z]}],carried:0,deliveryOrder:[],deliveryBays:{}};
  const target={pos:[x,y,z],bay,dock:true,id:'QA BAY'};assert(canUse(s,target,w.blocks),'bay accessible '+[x,z]);assert.equal(interact(s,target,w.blocks),'delivered');assert(Math.abs(parcelPositions(s)[0][0]-x)<1);
 }
 for(const [x,z] of EXTRA_LOCKER_POINTS){
  assert(!base.some(b=>b[0]<x+.64&&b[2]>x-.64&&b[1]<z+.62&&b[3]>z-1.7&&b[4]<2.15&&b[5]>.03),'locker clash '+[x,z]);
  const s={...newShift(),...profile,x:x+.35,y:0,z:z-2.15,yaw:Math.PI,pitch:-.5,bodyHeight:1.7,lockers:{},carried:-1};const l=lockerTarget(s,w.blocks);assert(l&&l.x===x&&l.z===z,'locker target '+[x,z]);assert.equal(useLocker(s,l),'opening');for(let k=0;k<40;k++)advanceLockers(s,dt,[s]);assert.equal(s.lockers[l.id].open,1);
 }
 if(!wide)for(const [x,z] of LOW_SHELTERS){
  assert(!base.some(b=>b[0]<x+1.32&&b[2]>x-1.32&&b[1]<z+.75&&b[3]>z-.75&&b[4]<2.35&&b[5]>.03),'rack clash '+[x,z]);
  const s={...newShift(),...profile,x,y:0,z:z+1.3,yaw:0,pitch:0,bodyHeight:1.06,grounded:true,states:[],cargo:[],lockers:{}};
  for(let i=0;i<36;i++)step(s,new Set(['KeyW','KeyC']),w.blocks,dt);
  assert(shelfRefuge(s,w.blocks),'worker shelter entrance '+[x,z,s.x,s.z]);
  const nav=indexBlocks(blocks);assert(freeAt(nav,x,z,{r:.35,y:0,h:.95}),'Imp can enter');for(const hh of [1.8,1.85,1.95])assert(!freeAt(nav,x,z,{r:.35,y:0,h:hh}),'tall ghost blocked');
  const hidden={...s,x,z,bodyHeight:1.06,hauntDirector:{delay:1e6,bag:[]},haunt:[],elapsed:20};assert(shelfRefuge(hidden,w.blocks));assert(!shelfRefuge({...hidden,bodyHeight:1.7},w.blocks));
 }
 console.log('LAYOUT4_PASS '+JSON.stringify({level,bays:docksFor(profile).length,lockers:lockersFor(profile).length,shelters:wide?0:LOW_SHELTERS.length}));
}
const {room,player}=createRoom('NEW444',100000,'QA0',4);assert.equal(snapshot(room,player).layoutRevision,4);assert.throws(()=>operateRoom(room,{op:'join',nickname:'QA1',layoutRevision:3},100000),e=>e.status===409);const p=operateRoom(room,{op:'join',nickname:'QA1',layoutRevision:4},100000);operateRoom(room,{op:'start',token:player.token,level:'easy'},100000);assert.equal(room.shared.layoutRevision,4);assert.equal(room.shared.hauntDirector.delay,25);assert.equal(room.shared.states.length,40);console.log('PASS layout revision compatibility');
