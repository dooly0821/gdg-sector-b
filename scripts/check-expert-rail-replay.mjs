import assert from 'node:assert/strict';
import {move,PHYSICS} from '../dist/movement.js';
import {createScene,newShift,step,surface} from '../dist/mission.js';
import {MOTION_VERSION,packMotion} from '../dist/motion-input.js';
import {createRoom,operateRoom} from '../server/room-core.js';
const [{blocks}]=createScene('normal',4);
const rail=blocks.find(b=>b[6]==='rail'&&!b[7]&&b[0]===11.03&&b[2]===11.12);
assert(rail,'visible upper warehouse rail fixture');
const [west,south,east,north,,top]=rail,z=(south+north)/2;
const idle=new Set(),along=new Set(['KeyW']),goEast=new Set(['KeyD']),flat=()=>0;
const near=(a,b)=>Math.abs(a-b)<1e-7;
const fall=(x,v=0)=>Object.assign(newShift(),{x,y:top+.04,z,yaw:0,pitch:0,vx:0,vy:-.75,vz:v,grounded:false});
for(const hz of [60,120]){
 const dt=1/hz;
 for(const x of [west-.19,east+.215]){
  const s=fall(x);
  for(let n=0;n<hz/5;n++)move(s,idle,blocks,dt,false,surface);
  assert(near(s.x,x)&&near(s.y,top)&&s.onRail&&s.grounded,'visible top catches feet from either side');
  for(let n=0;n<hz/4;n++){move(s,along,blocks,dt,false,surface);assert(near(s.y,top)&&s.onRail,'keeps rail footing while moving along it');}
  const before=s.y;move(s,along,blocks,dt,true,surface);
  assert(!s.onRail&&!s.grounded&&!s.vault&&s.y>before&&s.vy>0,'physical exit jump');
 }
 const miss=fall(west-.224);
 for(let n=0;n<hz/5;n++)move(miss,idle,blocks,dt,false,surface);
 assert(miss.y<top-.06,"no invisible landing on the intended rail beyond the existing vertical reach");
 // Same outer footprint but approaching from below does not pull the player up.
 const below=fall(east+.19);Object.assign(below,{y:top-.04,vy:-.01});
 move(below,idle,blocks,dt,false,surface);
 assert(!below.onRail&&below.y<top-.04,'no outer-margin snap up from below');
 // Static head and side collisions keep the original independent test paths.
 const simple=[-3,-.045,3,.045,2,3.04,'rail'];
 const head=Object.assign(newShift(),{x:0,y:.25,z:.20,vx:0,vy:5,vz:0,grounded:false});
 for(let n=0;n<hz/4;n++)move(head,idle,[simple],dt,false,flat);
 assert(head.y<.301&&head.vy<=0,'underside still blocks a rising head');
 const side=Object.assign(newShift(),{x:-.5,y:0,z:5.5,yaw:0,vx:0,vy:0,vz:0,grounded:true});
 for(let n=0;n<hz/2;n++)move(side,goEast,[[0,5,1,6,0,1.04,'rail']],dt,false,flat);
 assert(side.x<-.25&&side.y===0&&!side.onRail,'side still blocks with original body radius');
 console.log('PASS '+hz+'Hz actual rail landing, running on top, edge miss, departure jump and original collisions');
}
const t=100000;
for(const n of [2,3,4]){
 const {room,player}=createRoom('RAIL'+n,t,'Host',4),players=[player];
 for(let i=1;i<n;i++){
  const join=operateRoom(room,{op:'join',layoutRevision:4,nickname:'QA'+i},t);
  players.push(Object.values(room.players).find(p=>p.token===join.token));
 }
 operateRoom(room,{op:'start',token:player.token,level:'normal'},t);
 for(const p of players)operateRoom(room,{op:'ready',token:p.token},t);
 // Movement-only fixture. Isolate cargo & ghost state instead of merging a change to their behavior.
 room.shared.states.fill('CARRIED');room.shared.hauntDirector.delay=1e6;
 const locals=[],pending=players.map(()=>[]);
 for(const [i,p] of players.entries()){
  Object.assign(p.state,fall(i%2?west-.19:east+.19,i%2?-.1:0),{z:z+i*1.1});
  Object.assign(p,{motionMode:true,motionCredit:24,motionCreditAt:t,motionAck:0,motionEpoch:1});
  locals.push({...p.state,...room.shared,layoutRevision:4,skipLockerAdvance:true,coopPrediction:true});
 }
 const plan=f=>f<=12?{held:idle,jump:false,slide:false,yaw:0}:
   f<27?{held:new Set(['KeyW','ShiftLeft']),jump:false,slide:false,yaw:0}:
   f<37?{held:new Set(['KeyW','ShiftLeft','KeyC']),jump:f===28,slide:f===27,yaw:0}:
   f<52?{held:new Set(['KeyW','KeyA','KeyD','KeyC']),jump:false,slide:false,yaw:Math.PI/2}:
   {held:new Set(['KeyW','KeyD','ShiftLeft']),jump:false,slide:false,yaw:Math.PI};
 const sawRail=players.map(()=>false),sawAirAfterRail=players.map(()=>false);
 let maxHorizontal=0,maxYaw=0;
 for(let f=1;f<=72;f++){
  const {held,jump,slide,yaw}=plan(f);
  for(const [i,l] of locals.entries()){
   l.yaw=yaw;l.pitch=0;if(slide)l.slideRequested=true;
   const x=l.x,z=l.z;step(l,held,blocks,1/60,jump);
   maxHorizontal=Math.max(maxHorizontal,Math.hypot(l.x-x,l.z-z));
   sawRail[i]||=l.onRail;
   sawAirAfterRail[i]||=sawRail[i]&&!l.grounded;
   pending[i].push(packMotion(f,held,yaw,0,jump,slide));
  }
  if(![12,24,42,54,72].includes(f))continue; // 200–300 ms synthetic batches
  const now=t+Math.round(f*1000/60);
  for(const [i,p] of players.entries()){
   const r=operateRoom(room,{op:'sync',token:p.token,inputSeq:f,input:{keys:[...held],yaw,pitch:0},motion:{version:MOTION_VERSION,epoch:1,frames:pending[i].splice(0)}},now);
   assert.equal(r.snapshot.motionAck,f,'all delivered motion is acknowledged');
   for(const k of ['x','y','z','vx','vy','vz','bodyHeight','grounded','onRail']){
    const a=r.snapshot.self[k],b=locals[i][k];
    assert(a===b||typeof a==='number'&&near(a,b),`player ${i} @${f}: ${k} ${a} != ${b}`);
   }
   maxYaw=Math.max(maxYaw,Math.abs(r.snapshot.self.yaw-locals[i].yaw));
  }
 }
 assert(sawRail.every(Boolean)&&sawAirAfterRail.every(Boolean));
 assert(maxHorizontal<=PHYSICS.bhopCap/60+.018&&maxYaw===0,'bounded motion, no camera correction');
 console.log('PASS '+n+' players: delayed rail landing, sprint+slide+jump, simultaneous A/D and sharp turns, same predicted/server motion');
}
