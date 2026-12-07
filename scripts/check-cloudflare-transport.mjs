import assert from 'node:assert/strict';
import {RoomSocketTransport} from '../dist/room-socket.js';
import {CoopClient} from '../dist/multiplayer.js';
import {QaRooms,reply} from '../cloudflare/qa-room.js';
const qa=new QaRooms();
class FakeSocket extends EventTarget{
 constructor(){super();this.readyState=0;queueMicrotask(()=>{this.readyState=1;this.dispatchEvent(new Event('open'));});}
 send(raw){const r=reply(qa,raw);queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(r)})));}
 close(){this.readyState=3;this.dispatchEvent(new Event('close'));}
}
for(const n of [2,3,4]){
 const sockets=Array.from({length:n},()=>new RoomSocketTransport('ws://local',{WebSocketClass:FakeSocket}));
 const clients=sockets.map(s=>new CoopClient(null,null,null,s));
 try{
  const host=await clients[0].request('create',{nickname:'QA0'});clients[0].accept(host);
  for(let i=1;i<n;i++){const c=clients[i],v=await c.request('join',{room:host.snapshot.room,nickname:'QA'+i});c.accept(v);}
  clients[0].accept(await clients[0].request('start'));for(const c of clients)c.accept(await c.request('ready'));
  for(const c of clients){c.accept(await c.request('sync'));assert.equal(c.snapshot.players.length,n);assert.equal(c.snapshot.phase,'playing');}
  await assert.rejects(clients[0].request('sync',{token:'0'.repeat(48)}),{status:401});
  for(const c of [...clients].reverse())assert.equal((await c.request('leave')).left,true);
  assert.equal(sockets.every(s=>s.pending.size===0),true);
 }finally{for(const s of sockets)s.close();}
}
console.log('PASS injected CoopClient WebSocket adapter 2/3/4 (in-process transport fixture, not real browser)');
