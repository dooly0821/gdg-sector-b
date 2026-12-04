import assert from 'node:assert/strict';
import {createXRoom,operateXRoom,advanceXRoom,xSnapshot} from '../server/sector-x-room.js';
import {xRescueTargets,xDownedLayer,updateXRescue,drawXRescueMap} from '../dist/sector-x-rescue.js';
import {XCoopClient} from '../dist/sector-x-coop-client.js';

for(const count of [2,3,4]){
 const t=100000,{room,player:host}=createXRoom('1234ABCD',t,'Rescuer',11);
 for(let i=1;i<count;i++)operateXRoom(room,{op:'join',nickname:'Peer'+i},t);
 const list=Object.values(room.players),peer=list[1];
 operateXRoom(room,{op:'start',token:host.token},t,true);
 for(const p of list)operateXRoom(room,{op:'ready',token:p.token},t);
 Object.assign(host.state,{x:-14,y:0,z:90,grounded:true});
 Object.assign(peer.state,{x:-14,y:2.3,z:89,grounded:false,vy:0});
 peer.hp=0;
 assert.equal(xRescueTargets(xSnapshot(room,host),host.state)[0].near,false);
 for(let i=1;i<=60;i++)advanceXRoom(room,t+i*1000/60);
 assert.equal(peer.state.y,0,'airborne casualty needs to reach ground');
 assert.equal(peer.state.grounded,true);
 const snap=xSnapshot(room,host),target=xRescueTargets(snap,host.state)[0];
 assert.equal(target.near,true);assert.equal(target.floor,1);
 snap.players.find(p=>p.id===peer.id).hidden=true;
 const client=new XCoopClient(room.code,host.token,'',snap);
 assert.equal(client.peerLayers(host.state).filter(p=>p.group===3).length,count-1);
 assert.equal(xDownedLayer(target.p).matrix[5],0,'downed proxy should be horizontal');
 for(let i=61;i<=138;i++){host.lastInput=t+i*1000/60;host.keys=['KeyE'];advanceXRoom(room,t+i*1000/60);}
 assert.equal(peer.hp,50,'existing 1.3-second revive should work after landing');
 assert.deepEqual(xRescueTargets(xSnapshot(room,host),host.state),[]);
}
const s={x:0,y:0,z:0,yaw:0},p={id:'one',name:'Peer',slot:1,x:0,y:9,z:12,hp:0,revive:.65};
const [item]=xRescueTargets({phase:'playing',self:{hp:100},you:'me',players:[p]},s);
assert.equal(item.floor,3);assert(!item.near);
const classes=new Map(),fake={firstElementChild:{},lastElementChild:{},classList:{toggle:(k,v)=>classes.set(k,v)},style:{setProperty(){}}},root={children:[fake]};
updateXRescue(root,{project:()=>null},[item]);
assert(classes.get('edge'));assert.match(fake.lastElementChild.textContent,/Peer · 3층 · 15m/);
updateXRescue(root,{project:()=>[.15,.10]},[{...item,near:true}]);
assert(!classes.get('edge'));assert.match(fake.lastElementChild.textContent,/E 1\.3초 유지 \(50%\)/);
const drawn=[];
const ctx={save(){},restore(){},beginPath(){},arc(){},fill(){},stroke(){},moveTo(){},lineTo(){},strokeText(){},fillText:s=>drawn.push(s)};
drawXRescueMap(ctx,[item],x=>x,z=>z,1);assert.deepEqual(drawn,['3F']);
updateXRescue(root,{project:()=>null},[]);assert(root.hidden);assert(fake.hidden);
console.log('PASS Boss rescue: 2/3/4, airborne landing, hidden body proxy, cross-floor/offscreen labels, map mark, E-1.3s revive and cleanup');

 {
 for(const count of [2,3,4]){
  let t=2000000;const {room:r,player}=createXRoom('AABBCCDD',t,'QA0'),tokens=[player.token];
  for(let i=1;i<count;i++)tokens.push(operateXRoom(r,{op:'join',nickname:'QA'+i},t).token);
  operateXRoom(r,{op:'start',token:tokens[0]},t,true);for(const token of tokens)operateXRoom(r,{op:'ready',token},t);
  const sync=(i,extra={})=>operateXRoom(r,{op:'sync',token:tokens[i],frames:[],seq:1,...extra},t).snapshot;
  sync(0,{macro:[1,5]});assert.equal(sync(1).players.find(p=>p.id===player.id).macro[0],5);
  player.hp=0;t+=500;assert.equal(sync(0,{macro:[2,0]}).macroAck,2);assert.equal(sync(1).players.find(p=>p.id===player.id).macro[0],0);
  t+=500;sync(0,{macro:[3,1,'살려줘!!']});assert.equal(sync(1).players.find(p=>p.id===player.id).macro[2],'살려줘!!');t+=3100;sync(1);assert(!player.macro);
 }
 console.log('PASS Boss macro 2–4 players including downed help and expiry');
 }
