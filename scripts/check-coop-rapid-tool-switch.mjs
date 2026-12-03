import assert from 'node:assert/strict';
import {createRoom,operateRoom,serializeRoom} from '../server/room-core.js';
import {DOCKS} from '../dist/mission.js';
import {packMotion,MOTION_VERSION} from '../dist/motion-input.js';
function run(count,level,startLit,mode,pulses){
 let now=100000,inputSeq=0,frame=0,commandSeq=0;
 let {room,player}=createRoom('QAFLOW',now,'HostQA',4);
 const token=player.token;
 for(let i=1;i<count;i++)operateRoom(room,{op:'join',nickname:'Peer'+i,layoutRevision:4},now);
 operateRoom(room,{op:'start',token,level},now);
 for(const p of Object.values(room.players))operateRoom(room,{op:'ready',token:p.token},now);
 room.shared.hauntDirector.delay=1e8;
 room.shared.cargo[0]={id:'QA-CARGO',area:'QA',pos:[3,0,17]};
 room.shared.states.fill('CARRIED');
 room.shared.states[0]=mode==='pickup'?'AVAILABLE':'CARRIED';
 const [dx,dy,dz]=DOCKS[0];
 Object.assign(player.state,{x:mode!=='deliver'?3:dx,y:mode!=='deliver'?0:dy,z:mode!=='deliver'?18.4:dz+1.08,yaw:0,pitch:-.65,bodyHeight:1.7,grounded:true,vx:0,vy:0,vz:0,flashlight:startLit,flashAmount:startLit?1:0,carried:mode==='pickup'?-1:0});
 function sync(n,commands=[],replay=false){
  now+=n*1000/60;
  const pending=Array.from({length:n},()=>packMotion(++frame,new Set(),0,-.65,false,false));
  const body={op:'sync',token,inputSeq:++inputSeq,input:{keys:[],yaw:0,pitch:-.65},motion:{version:MOTION_VERSION,epoch:1,frames:pending},commands};
  const res=operateRoom(room,body,now);
  assert.equal(res.snapshot.motionAck,frame);
  if(replay){
   const dup=operateRoom(room,body,now);
   assert.equal(dup.snapshot.motionAck,res.snapshot.motionAck);
   assert.equal(dup.snapshot.ack,res.snapshot.ack);
  }
  return res.snapshot;
 }
 const s=sync(2,[{type:'use',seq:++commandSeq,motionTick:2,yaw:0,pitch:-.65,...(mode==='pickup'?{cargoIndex:0}:{})}]);
 assert(s.self.handAction,'real E input should start hand action '+count+' '+level+' '+mode);
 const tools=Array.from({length:pulses},(_,i)=>({type:'torch',seq:++commandSeq,motionTick:3+i}));
 const during=sync(4,tools,true);
 assert.equal(during.self.flashlight,false,'tool stays stowed during animation');
 assert.equal(during.ack,commandSeq,'Q commands acknowledged in order');
 room=JSON.parse(serializeRoom(room));
 for(let i=0;i<6;i++)sync(6,[],true);
 player=Object.values(room.players).find(p=>p.token===token);
 assert.equal(player.state.handAction,null);
 assert.equal(player.state.flashlight,pulses%2?!startLit:startLit,'Q intent must apply after '+mode+' / '+count+' '+level+' / '+startLit+' + '+pulses);
 assert.equal(room.shared.states[0],mode==='pickup'?'CARRIED':mode==='drop'?'AVAILABLE':'DELIVERED');
 if(mode==='drop')assert(Array.isArray(room.shared.parked[0]),'drop uses actual authoritative placement');
}
let n=0;
for(const count of [2,3,4])for(const level of ['normal','hell'])for(const start of [false,true])for(const mode of ['pickup','deliver','drop'])for(const presses of [0,1,2]){run(count,level,start,mode,presses);n++;}
console.log('PASS '+n+' real co-op E/Q sequences, duplicate poll idempotence and serialized intent, 2–4 players');

// A downed teammate appears beside a player in the first ticks of pickup.
// A quick E tap cancels pickup even if the key is already up on the snapshot.
for(const startLit of [false,true]){
 let now=100000;const {room,player}=createRoom('QACAN',now,'HostQA',4);
 const guest=operateRoom(room,{op:'join',nickname:'PeerQA',layoutRevision:4},now);
 operateRoom(room,{op:'start',token:player.token,level:'normal'},now);
 for(const p of Object.values(room.players))operateRoom(room,{op:'ready',token:p.token},now);
 room.shared.hauntDirector.delay=1e8;
 room.shared.cargo[0]={id:'QA-CARGO',area:'QA',pos:[3,0,17]};
 room.shared.states.fill('CARRIED');room.shared.states[0]='AVAILABLE';
 Object.assign(player.state,{x:3,y:0,z:18.4,yaw:0,pitch:-.65,grounded:true,bodyHeight:1.7,flashlight:startLit,flashAmount:startLit?1:0});
 function send(frame,commands){
  now+=1000/60;
  return operateRoom(room,{op:'sync',token:player.token,inputSeq:frame,input:{keys:[],yaw:0,pitch:-.65},motion:{version:MOTION_VERSION,epoch:1,frames:[packMotion(frame,new Set(),0,-.65,false,false)]},commands},now).snapshot;
 }
 assert(send(1,[{type:'use',seq:1,motionTick:1,yaw:0,pitch:-.65,cargoIndex:0}]).self.handAction);
 send(2,[{type:'torch',seq:2,motionTick:2}]);
 const peer=Object.values(room.players).find(p=>p.token===guest.token);
 Object.assign(peer.state,{x:3,y:0,z:19.1,grounded:true,failed:true});
 const r=send(3,[{type:'use',seq:3,motionTick:3,yaw:0,pitch:-.65}]);
 assert.equal(r.self.handAction,null,'revive intention cancels unfinished pickup');
 assert.equal(r.self.flashlight,!startLit,'cancelled pickup also applies queued torch state');
 assert.equal(room.shared.states[0],'AVAILABLE');
}
console.log('PASS quick E handoff to revive restores pending lamp intent without consuming cargo');
