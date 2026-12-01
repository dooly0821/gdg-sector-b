import assert from 'node:assert/strict';
import {confirmNetworkContact} from '../dist/network-capture.js';
import {createRoom,operateRoom,tickRoom,snapshot} from '../server/room-core.js';
import {warningList,acknowledgeWarnings} from '../dist/threat-warning.js';
import {packMotion,MOTION_VERSION} from '../dist/motion-input.js';
import {updateHaunt} from '../dist/haunt.js';
import {newShift} from '../dist/mission.js';
const dt=1/60;
for(const count of [2,3,4])for(const level of ['easy','normal','hard','hell']){
 for(let kind=0;kind<4;kind++){
  const p={id:'worker',netMotionEpoch:1,netMotionAck:12},a={};
  assert(!confirmNetworkContact(p,a,10,true));assert(!confirmNetworkContact(p,a,10.2,true));p.netMotionAck=20;assert(!confirmNetworkContact(p,a,10.21,false));assert(!confirmNetworkContact(p,a,10.22,true));p.netMotionAck=21;assert(!confirmNetworkContact(p,a,10.4,true,true));assert(!confirmNetworkContact(p,a,10.5,true));p.netMotionAck=22;assert(confirmNetworkContact(p,a,10.65,true));p.netMotionEpoch=2;assert(!confirmNetworkContact(p,a,10.8,true));
  // Actual attack geometry, not just the helper: first warning ACK, then
  // stationary stale motion, then fresh motion. Never allow stale capture.
  const s={...newShift(undefined,level),id:'worker',x:0,z:1.5,yaw:Math.PI,bodyHeight:1.7,netMotionAck:10,netMotionEpoch:1,hauntDirector:{delay:1e6,bag:[]},haunt:[{kind,x:0,z:0,yaw:0,phase:0,age:2,life:100,speed:0,timer:.5,state:'alert',pursuit:true,chargeTarget:[0,1.5],path:[[0,0]],pathIndex:0,direction:1,aggression:1}]};
  for(let i=0;i<100;i++){s.elapsed+=dt;updateHaunt(s,[],[0,0,-1],dt,()=>.42);assert(!s.failed);}
  acknowledgeWarnings(s,warningList(s).map(w=>w.id),s.elapsed);
  for(let i=0;i<240;i++){s.elapsed+=dt;s.netHitProtected=true;updateHaunt(s,[],[0,0,-1],dt,()=>.42);assert(!s.failed,'stale hit');}
  s.netHitProtected=false;
  for(let i=0;i<120;i++){s.elapsed+=dt;updateHaunt(s,[],[0,0,-1],dt,()=>.42);assert(!s.failed,'no new motion after contact');}
  for(let i=0;i<600&&!s.failed;i++){s.elapsed+=dt;if(i%8===0)s.netMotionAck++;updateHaunt(s,[],[0,0,-1],dt,()=>.42);}
  assert(s.failed,'valid capture remains possible '+level+'/'+kind);
 }
 let now=100000;const {room,player}=createRoom('NET444',now,'QA0',4),players=[player];
 for(let i=1;i<count;i++){const j=operateRoom(room,{op:'join',nickname:'QA'+i,layoutRevision:4},now);players.push(Object.values(room.players).find(p=>p.token===j.token));}
 operateRoom(room,{op:'start',token:player.token,level},now);for(const p of players)operateRoom(room,{op:'ready',token:p.token},now);room.shared.hauntDirector.delay=1e6;
 const send=(p,frames,latest)=>operateRoom(room,{op:'sync',token:p.token,inputSeq:(p.lastInputSeq??0)+1,input:{keys:[],yaw:0,pitch:0},motion:{version:MOTION_VERSION,epoch:p.motionEpoch??1,frames,latest},commands:[]},now);
 for(const p of players)send(p,[packMotion(1,new Set(),0,0,false,false)],1);
 now+=1750;for(const p of players)send(p,Array.from({length:96},(_,i)=>packMotion(i+2,new Set(),0,0,false,false)),106);
 assert(players.every(p=>p.motionOutstanding===9));now+=250;for(const p of players)send(p,Array.from({length:9},(_,i)=>packMotion(i+98,new Set(),0,0,false,false)),106);assert(players.every(p=>p.motionOutstanding===0&&p.motionAck===106));
 console.log('CAPTURE_MATRIX '+JSON.stringify({count,level,kinds:4,staleProtection:true,freshContact:true,backlogDrained:true}));
}
