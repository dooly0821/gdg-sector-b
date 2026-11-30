import assert from 'node:assert/strict';
import {createRoom,operateRoom,snapshot,serializeRoom} from '../server/room-core.js';
import {createScene,newShift} from '../dist/mission.js';
import {upperRoutes} from '../dist/upper-routes.js';
import {applyCoopSnapshot} from '../dist/multiplayer.js';
for(const level of ['normal','hard']){assert.equal(upperRoutes(createScene(level,1)[0].blocks).length,0);assert(upperRoutes(createScene(level,2)[0].blocks).some(r=>r.parent));}
let now=100000;const old=createRoom('OLD123',now,'Old worker');delete old.room.layoutRevision;
const joined=operateRoom(old.room,{op:'join',nickname:'New worker',layoutRevision:2},now);
assert.equal(joined.snapshot.layoutRevision,1);assert.equal(snapshot(old.room,old.player).layoutRevision,1);
const fresh=createRoom('NEW123',now,'New host',2);assert.equal(JSON.parse(serializeRoom(fresh.room)).layoutRevision,2);
assert.throws(()=>operateRoom(fresh.room,{op:'join',nickname:'Old worker'},now),e=>e.status===409);
const guest=operateRoom(fresh.room,{op:'join',nickname:'New guest',layoutRevision:2},now);
assert.equal(guest.snapshot.layoutRevision,2);
operateRoom(fresh.room,{op:'start',token:fresh.player.token,level:'easy'},now);
for(const token of [fresh.player.token,guest.token])operateRoom(fresh.room,{op:'ready',token},now);
assert.equal(fresh.room.phase,'playing');
const s=newShift();applyCoopSnapshot(s,snapshot(fresh.room,fresh.player),true);assert.equal(s.layoutRevision,2);
console.log('PASS layout revision: existing rooms unchanged, new rooms use upper geometry, old tabs cannot join mismatched new rooms');
