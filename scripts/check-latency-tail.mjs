import assert from 'node:assert/strict';
import {createSyncEngine} from '../server/room-sync.js';
import {createSyncEngine as baseline} from '../server/room-sync-baseline.mjs';
import {CoopClient} from '../dist/multiplayer.js';
import {MOTION_VERSION} from '../dist/motion-input.js';
import {createRoom,operateRoom,serializeRoom} from '../server/room-core.js';
// Deterministic transport model: isolate exact CAS wait and replay behaviour.
// Not an internet RTT measurement.
async function trial(factory,players,level){
 let now=1795758000000,waited=0,reads=0,compares=0,conflicts=0;
 const {room,player}=createRoom('LAT234',now,'QA0',3),tokens=[player.token];
 for(let i=1;i<players;i++)tokens.push(operateRoom(room,{op:'join',nickname:'QA'+i,layoutRevision:3},now).token);
 operateRoom(room,{op:'start',token:tokens[0],level},now);
 for(const token of tokens)operateRoom(room,{op:'ready',token},now);
 room.shared.hauntDirector.delay=1e6;
 let stored=serializeRoom(room);
 // Distinct process-local caches, one per worker, force warm stale conflicts.
 const engines=tokens.map(()=>factory({read:async()=>{reads++;now+=30;return stored;},compare:async(_,old,next)=>{compares++;now+=30;if(old!==stored){conflicts++;return [2,stored];}stored=next;return [1];},operate:operateRoom,serialize:serializeRoom,error:(m,status)=>Object.assign(Error(m),{status}),clock:()=>now,sleep:async ms=>{waited+=ms;now+=ms;},random:()=>.5}));
 const lat=[];
 for(let i=0;i<90;i++){
  const k=i%players,start=now,token=tokens[k];const seq=Math.floor(i/players)+1;
  const res=await engines[k].sync('room',{}, {op:'sync',token,inputSeq:seq,input:{keys:['KeyW'],yaw:k*Math.PI/2,pitch:0},commands:[]});
  assert.equal(res.snapshot.inputAck,seq);assert.equal(res.snapshot.layoutRevision,3);assert.equal(res.snapshot.players.length,players);assert.equal(res.snapshot.phase,'playing');
  lat.push(now-start);
 }
 const s=JSON.parse(stored);assert.equal(Object.keys(s.players).length,players);
 return {waited,reads,compares,conflicts,median:lat.slice().sort((a,b)=>a-b)[44],p95:lat.slice().sort((a,b)=>a-b)[85],max:Math.max(...lat)};
}
for(const level of ['easy','normal','hard','hell'])for(const n of [2,3,4]){
 const before=await trial(baseline,n,level),after=await trial(createSyncEngine,n,level);
 assert.equal(after.compares,before.compares);assert.equal(after.conflicts,before.conflicts);assert.equal(after.reads,before.reads);assert(after.waited<before.waited);assert(after.p95<before.p95);assert(after.max<=before.max);
 console.log('TAIL_MATRIX '+JSON.stringify({level,players:n,before,after}));
}
let calls=0;const c=new CoopClient();c.running=true;c.snapshot={phase:'playing',motionProtocol:MOTION_VERSION};c.enableMotion=true;c.inputChanged=()=>calls++;
for(let i=0;i<1000;i++)c.lookChanged();
assert.equal(calls,0,'motion look must not trigger an extra poll');c.command('torch');assert.equal(calls,1);assert.equal(c.queue.length,1);c.command('jump');assert.equal(calls,2);c.enableMotion=false;c.lookChanged();assert.equal(calls,3,'legacy look retains immediate update');
console.log('PASS look-only coalescing, immediate action and legacy input');
