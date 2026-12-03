import assert from 'node:assert/strict';
import {createXRoom,operateXRoom,advanceXRoom,xSnapshot} from '../server/sector-x-room.js';
import {createSectorX,createXLockerState} from '../dist/sector-x-map.js';
import {X_DT,encodeXMotion,decodeXMotion,stepXMotion} from '../dist/sector-x-motion.js';

const base=100000,world=createSectorX();
for(const n of [2,3,4]){
 const {room,player:host}=createXRoom('EXPERT11',base,'Host',22);
 for(let i=1;i<n;i++)operateXRoom(room,{op:'join',nickname:'Peer'+i},base);
 const players=Object.values(room.players);
 operateXRoom(room,{op:'start',token:host.token},base,true);
 for(const p of players)operateXRoom(room,{op:'ready',token:p.token},base);
 Object.assign(host.state,{x:-14,z:94,y:0});
 // One fixed cargo target to exercise the normal authoritative pickup flow,
 // then leave the room's dynamic cargo logic, movement and timings unchanged.
 room.cargo=[{x:-14,z:92.5,y:0,id:1,ready:0}];
 const queues=players.map(()=>[]),snapSeq=players.map(()=>0);
 const refs=players.map(p=>({s:{...p.state},p:{hp:100,impact:null},history:[{...p.state}],lockers:createXLockerState()}));
 let sliding=false,doubleJump=false,hop=false,quickTurn=false,processed=0,useResults=[];
 for(let t=1;t<=420;t++){
  const now=base+t*X_DT*1000;
  for(let i=0;i<n;i++){
   const phase=t<120?t:(t-120)%90+120;
   const held=new Set(['KeyW','ShiftLeft',...(phase===21?['KeyV']:[]),
    ...(phase>=34&&phase<42?['KeyA','KeyC']:[]),...(phase>=120?['KeyC','Space']:[]),...(i===0&&(t===21||t===22)?['KeyE']:[])]);
   const yaw=t<31?0:t<44?-.45:t<70?.60:Math.floor(t/90)%2?Math.PI:0;
   const f=encodeXMotion(t,held,yaw,0,t===21||t===32||t===81||t===120,i===0&&(t===21||t===22)?1:0);
   const ref=refs[i];stepXMotion(ref.s,ref.p,decodeXMotion(f),world.blocks,ref.lockers);
   ref.history.push({...ref.s});queues[i].push(f);
  }
  for(let i=0;i<n;i++)if((t+i)%5===0){
   const p=players[i],prev=p.useAck;
   operateXRoom(room,{op:'sync',token:p.token,seq:++snapSeq[i],frames:queues[i].slice(p.frameAccepted)},now);
   if(i===0&&p.useAck!==prev)useResults.push(p.useResult);
  }
  advanceXRoom(room,now);
  for(let i=0;i<n;i++){
   const p=players[i],ref=refs[i].history[p.frameAck];
   for(const k of ['x','y','z','vx','vy','vz','yaw','pitch','airJumpUsed','hopBoosted'])assert.equal(p.state[k],ref[k],n+' players tick '+t+' state '+k);
   if(i===0){sliding||=p.state.slideTime>0;doubleJump||=p.state.airJumpUsed===true;hop||=p.state.hopBoosted===true;quickTurn||=p.state.yaw===Math.PI;}
  }
  const snap=xSnapshot(room,host);
  assert.equal(snap.self.hp,100);
  if(snap.useAck===1){processed++;assert.equal(snap.useResult,'화물 집기 완료');assert.equal(snap.self.carry,1);}
 }
 assert(sliding&&doubleJump&&hop&&quickTurn,'must actually enter slide/double jump/bhop/180° turn: '+[sliding,doubleJump,hop,quickTurn]);
 assert(processed>0);assert.equal(host.useAck,1);assert.equal(host.carry,1);
 assert(useResults.length<=1,'repeated edge must not produce a second use result');
 console.log('PASS Sector X expert controls',n,'players: sprint+slide+jump+E, actual double jump/bhop/turn, one pickup ACK and exact pose replay');
}
