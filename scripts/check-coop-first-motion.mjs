import assert from 'node:assert/strict';
import {createRoom,operateRoom} from '../server/room-core.js';
import {CoopClient} from '../dist/multiplayer.js';
import {packMotion,MOTION_VERSION,MAX_MOTION_BATCH} from '../dist/motion-input.js';

const start=100000;
function fixture(layout,level,count){
 const {room,player}=createRoom('STUCKQ',start,'QA0',layout);
 const tokens=[player.token];
 for(let i=1;i<count;i++)tokens.push(operateRoom(room,{op:'join',nickname:'QA'+i,layoutRevision:layout},start).token);
 operateRoom(room,{op:'start',token:tokens[0],level},start);
 for(const token of tokens)operateRoom(room,{op:'ready',token},start);
 room.shared.hauntDirector.delay=1e6;
 return {room,tokens,players:Object.values(room.players)};
}

let cases=0,min=Infinity;
for(const layout of [1,2,3,4])for(const level of ['easy','normal','hard','hell'])for(const key of ['KeyW','KeyA','KeyS','KeyD','Space']){
 const {room,tokens,players}=fixture(layout,level,4);
 const at=players.map(({state:s})=>[s.x,s.y,s.z]),moved=at.map(()=>0),keys=new Set([key]);
 for(let i=1;i<=12;i++)for(const [j,token] of tokens.entries()){
  const motion={version:MOTION_VERSION,epoch:1,latest:i,frames:[packMotion(i,keys,0,0,key==='Space'&&i===1,false)]};
  const {snapshot:s}=operateRoom(room,{op:'sync',token,inputSeq:i,input:{keys:[key],yaw:0,pitch:0},motion},start+i*17);
  assert.equal(s.motionAck,i);
  const [x,y,z]=at[j];
  moved[j]=Math.max(moved[j],key==='Space'?s.self.y-y:Math.hypot(s.self.x-x,s.self.z-z));
 }
 min=Math.min(min,...moved);cases++;
 assert(moved.every(d=>d>.05),JSON.stringify({layout,level,key,moved}));
}
console.log('PASS '+cases+' spawn/layout/difficulty/key cases across all four slots; minimum travel/height '+min.toFixed(3)+' m');


// Drop only one participant's network requests briefly. The remaining players
// keep progressing, and ordinary retransmission must recover once restored.
for(const count of [2,3,4]){
 const {room,tokens,players}=fixture(4,'normal',count);
 const clients=tokens.map(()=>{const c=new CoopClient();c.enableMotion=true;return c;});
 const look={x:0,y:0,z:0,yaw:0,pitch:0},keys=new Set(['KeyW']);
 const at=[players[0].state.x,players[0].state.z];
 function sync(j,i){
  const c=clients[j],motion={version:MOTION_VERSION,epoch:c.motionEpoch??1,latest:c.motionSeq,frames:c.motionFrames.slice(0,MAX_MOTION_BATCH).map(a=>a.frame)};
  const r=operateRoom(room,{op:'sync',token:tokens[j],inputSeq:i+1,input:{keys:[...keys],yaw:look.yaw,pitch:0},motion},start+i*17);
  c.accept(r);return r.snapshot;
 }
 for(let j=0;j<count;j++)sync(j,0);
 let advance=0;
 for(let i=1;i<=390;i++){
  look.yaw=i*.0005;
  for(const c of clients)c.recordMotion(look,keys,false,false,start+i*17);
  if(i===225)assert(!clients[0].canRecordMotion(),'affected player reaches its input bound');
  if(i%5)continue;
  for(let j=1;j<count;j++)assert.equal(sync(j,i).motionAck,i,'unaffected teammates continue');
  if(i<=225)continue;
  const s=sync(0,i);
  if(i===230){assert(s.motionAck>0);assert(clients[0].canRecordMotion(),'first recovery reply reopens queue');}
  advance=s.motionAck;
 }
 const s=clients[0].snapshot.self;
 assert(advance>250&&Math.hypot(s.x-at[0],s.z-at[1])>.5,'affected movement resumes');
 console.log('PASS one-client 3.8s outage/recovery with '+count+' players; teammates uninterrupted');
}
