import assert from 'node:assert/strict';
import {createRoom,operateRoom,snapshot} from '../server/room-core.js';
import {selectSectorX,buildSectorXTransfer} from '../server/sector-x-handoff.js';
import {operateXRoom} from '../server/sector-x-room.js';
const now=100000;
for(const count of [2,3,4]){
 const {room,player:host}=createRoom('GDGS22',now,'HOST',4);
 for(let i=1;i<count;i++)operateRoom(room,{op:'join',nickname:'P'+i,layoutRevision:4},now);
 const team=Object.values(room.players);
 assert.throws(()=>selectSectorX(room,team[1].token,true),{status:403});
 assert.throws(()=>selectSectorX(room,host.token,false),{status:403});
 selectSectorX(room,host.token,true);
 assert.equal(snapshot(room,team[1]).sectorXSelected,true);
 operateRoom(room,{op:'difficulty',token:host.token,level:'hard'},now);
 assert.equal(snapshot(room,host).sectorXSelected,false);
 assert.equal(snapshot(room,team[1]).sectorXSelected,false);
 selectSectorX(room,host.token,true);
 assert.throws(()=>buildSectorXTransfer(room,host.token,false,'AABBCCDD',now),{status:403});
 const x=buildSectorXTransfer(room,host.token,true,'AABBCCDD',now);
 assert.equal(room.phase,'sector-x');assert.equal(x.phase,'loading');
 assert.equal(Object.keys(x.players).length,count);
 assert.equal(snapshot(room,host).sectorXRoom,x.code);
 assert.ok(!JSON.stringify(snapshot(room,host)).includes(team[1].token));
 for(const p of team){const s=operateXRoom(x,{op:'status',token:p.token},now).snapshot;assert.equal(s.players.find(a=>a.id===s.you).name,p.name);assert.equal(s.phase,'loading');assert.ok(!JSON.stringify(s).includes(host.token));}
 for(const p of team)operateXRoom(x,{op:'ready',token:p.token},now);
 assert.equal(x.phase,'playing');
 assert.throws(()=>operateXRoom(x,{op:'join',nickname:'OUTSIDER'},now),{status:409});
 assert.throws(()=>buildSectorXTransfer(room,host.token,true,'EEFF1122',now),{status:409});
}
console.log('PASS Sector X owner-only same-team transfer, 2/3/4 players, ready barrier, no token leakage or repeat start');
