import assert from 'node:assert/strict';
import {createScene,step} from '../dist/mission.js';
import {createSectorX,createXLockerState} from '../dist/sector-x-map.js';
import {createRoom,operateRoom} from '../server/room-core.js';
import {createXRoom,operateXRoom,advanceXRoom} from '../server/sector-x-room.js';
import {packMotion,MOTION_VERSION} from '../dist/motion-input.js';
import {encodeXMotion,decodeXMotion,stepXMotion} from '../dist/sector-x-motion.js';
import * as normal from '../dist/movement.js';
import * as boss from '../dist/sector-x-movement.js';

const fresh=(x,y,z,grounded=true)=>({x,y,z,yaw:0,vx:0,vy:0,vz:0,bodyHeight:1.7,grounded,elapsed:0,steps:0,carried:-1});
const empty=new Set(),right=new Set(['KeyD']),left=new Set(['KeyA']),flat=()=>0;
const maps=[
 ['normal',normal,createScene('normal',4)[0].blocks,[[9.975,16.57,.13],[6.43,-.285,1.1877426470588242]]],
 ['boss',boss,createSectorX().blocks,[[-26.175,41.075,.16],[-26.095,41.21,.83]]]
];
const near=(a,b)=>Math.abs(a-b)<1e-7;
for(const [name,controller,blocks,props] of maps)for(const hz of [60,120]){
 const dt=1/hz;
 for(const [bx,bz,top] of props){
  const platform=blocks.find(b=>b[6]==='climb'&&near(b[0],bx)&&near(b[1],bz)&&near(b[5],top));
  assert(platform,`${name} tagged geometry changed; refresh real map fixture if intentionally moved`);
  const x=platform[0]-.25,z=(platform[1]+platform[3])/2;
  const s=fresh(x,platform[5]+.04,z,false);s.vy=-.75;
  const replay={...s};
  for(let f=0;f<hz/4;f++){
   controller.move(s,empty,blocks,dt,false,flat);
   controller.move(replay,empty,blocks,dt,false,flat);
   assert.deepEqual(s,replay);
   assert(near(s.x,x)&&near(s.z,z),'settling may not displace player horizontally');
  }
  assert(near(s.y,top)&&s.grounded,`${name} ${hz}Hz actual prop must retain a near-edge descent`);
  const oldX=s.x;let detached=false;
  for(let f=0;f<hz/4;f++){
   const old=s.x;controller.move(s,left,blocks,dt,false,flat);
   assert(s.x<=old+1e-7&&Math.abs(s.x-old)<=controller.PHYSICS.bhopCap*dt+.018,'move away without corner suction');
   detached||=s.y<top-.03;
  }
  assert(detached&&s.x<oldX-.27,`${name} can walk off a supported edge at ${hz}Hz`);
 }
 // Grounded low step should not drop back to the floor after it is accepted.
 const pallet=[[0,5,1,6,0,.15,'climb']];
 const walk=fresh(-.27,0,5.5);let on=false;
 for(let f=0;f<hz/5;f++){
  controller.move(walk,right,pallet,dt,false,flat);
  on||=near(walk.y,.15);
  if(on&&walk.x<.8)assert(near(walk.y,.15),'accepted low step should not lose footing');
 }
 assert(on&&walk.grounded&&walk.x>.1);
 // When there is no head clearance, the low step must remain blocked.
 const lowCeiling=[...pallet,[-2,4,2,7,1.78,2]];
 const blocked=fresh(-.45,0,5.5);
 for(let f=0;f<hz/2;f++)controller.move(blocked,right,lowCeiling,dt,false,flat);
 assert(blocked.x<-.25&&blocked.y===0&&!blocked.vault,'do not step through a low ceiling');
 // Higher static prop: no uphill snap from below and no side bypass.
 const tall=[[0,5,1,6,0,.83,'climb']],ground=fresh(-.45,0,5.5);
 for(let f=0;f<hz/2;f++)controller.move(ground,right,tall,dt,false,flat);
 assert(ground.x<-.25&&ground.y===0&&!ground.vault,'tall props still require a jump');
 // Unauthoritative/dynamic objects retain their old footing, as do ordinary walls.
 for(const [stationary,dynamic] of [[[],[[0,5,1,6,0,.83,'climb']]],[[[0,5,1,6,0,.83,'solid']],[]]]){
  const unassisted=fresh(-.25,.87,5.5,false);unassisted.vy=-.75;
  for(let f=0;f<hz/4;f++)controller.move(unassisted,empty,stationary,dt,false,flat,dynamic);
  assert(unassisted.y<.78&&!unassisted.vault,'do not broaden dynamic/ordinary support');
 }
 // Additional footing is not an invisible underside or a head collider.
 const rising=fresh(-.25,-.6,5.5,false);rising.vy=2;
 const overhead=[[0,5,1,6,1.12,1.3,'climb']];
 controller.move(rising,empty,overhead,dt,false,flat);
 assert(rising.vy>0&&rising.y>-.6,'no widened overhead contact');
 console.log(`PASS ${name} ${hz}Hz fixed pallet/crate footing, walk-off, ceiling, solid side and dynamic guards`);
}

// Four-player inputs queued in groups of six, using the real server and local
// prediction entry points on the exact same new footing and subsequent walk-off.
const stamp=100000,dt=1/60;
const pos=['x','y','z','vx','vy','vz','grounded'];
function equalPose(a,b){for(const k of pos)assert( a[k]===b[k] || (typeof a[k]==='number'&&near(a[k],b[k])),`${k}: ${a[k]} vs ${b[k]}`);}
const find=(blocks,[x,z,y])=>blocks.find(b=>near(b[0],x)&&near(b[1],z)&&near(b[5],y)&&b[6]==='climb');
const approach=block=>({...fresh(block[0]-.25,block[5]+.04,(block[1]+block[3])/2,false),vy:-.75});
{
 const {room,player}=createRoom('FOOT01',stamp,'Host',4), ps=[player];
 for(let i=1;i<4;i++){
  const join=operateRoom(room,{op:'join',layoutRevision:4,nickname:'QA'+i},stamp);
  ps.push(Object.values(room.players).find(p=>p.token===join.token));
 }
 operateRoom(room,{op:'start',token:player.token,level:'normal'},stamp);
 for(const p of ps)operateRoom(room,{op:'ready',token:p.token},stamp);
 room.shared.states.fill('CARRIED');room.shared.hauntDirector.delay=1e6;
 const [, ,blocks,props]=maps[0], b=find(blocks,props[0]);
 Object.assign(player.state,approach(b));Object.assign(player,{motionMode:true,motionCredit:24,motionCreditAt:stamp,motionAck:0,motionEpoch:1});
 const local={...player.state,...room.shared,layoutRevision:4,skipLockerAdvance:true,coopPrediction:true},pending=[];
 for(let f=1;f<=24;f++){
  const held=f<=12?empty:left;step(local,held,blocks,dt,false);
  pending.push(packMotion(f,held,0,0,false,false));
  if(f%6)continue;
  const now=stamp+Math.round(f*1000/60);
  const r=operateRoom(room,{op:'sync',token:player.token,inputSeq:f,input:{keys:[...held],yaw:0,pitch:0},motion:{version:MOTION_VERSION,epoch:1,frames:pending.splice(0)}},now);
  assert.equal(r.snapshot.motionAck,f);
  equalPose(r.snapshot.self,local);
  if(f===12)assert(near(local.y,b[5])&&local.grounded);
 }
 assert(local.y<b[5]-.05&&local.x<b[0]-.3);
 console.log('PASS normal four-player authoritative/predicted edge landing and walk-off under six-frame batching');
}
{
 const {room,player}=createXRoom('FOOT02',stamp,'Host',19),ps=[player];
 for(let i=1;i<4;i++){
  const join=operateXRoom(room,{op:'join',nickname:'QA'+i},stamp);
  ps.push(Object.values(room.players).find(p=>p.token===join.token));
 }
 operateXRoom(room,{op:'start',token:player.token},stamp,true);
 for(const p of ps)operateXRoom(room,{op:'ready',token:p.token},stamp);
 const [, ,blocks,props]=maps[1],b=find(blocks,props[0]);
 Object.assign(player.state,approach(b));
 const local={...player.state},lockers=createXLockerState(),peer={hp:100,impact:null},pending=[];
 for(let f=1;f<=24;f++){
  const held=f<=12?empty:left,frame=encodeXMotion(f,held,0,0,false);
  stepXMotion(local,peer,decodeXMotion(frame),blocks,lockers);pending.push(frame);
  if(f%6)continue;
  const sendAt=stamp+(f-6)*1000/60;
  operateXRoom(room,{op:'sync',token:player.token,seq:f,frames:pending.splice(0)},sendAt);
  advanceXRoom(room,stamp+f*1000/60+.001);
  assert.equal(player.frameAck,f);
  equalPose(player.state,local);
  if(f===12)assert(near(local.y,b[5])&&local.grounded);
 }
 assert(local.y<b[5]-.05&&local.x<b[0]-.3);
 console.log('PASS boss four-player authoritative/predicted edge landing and walk-off under six-frame batching');
}
