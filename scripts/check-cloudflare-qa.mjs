import assert from "node:assert/strict";
import {QaRooms,authorized,reply,decodeMessage} from "../cloudflare/qa-room.js";
assert.equal(authorized(null,undefined),false);
assert.equal(authorized("Bearer short","short"),false);
assert.equal(authorized("Bearer "+"a".repeat(32),"a".repeat(32)),true);
assert.throws(()=>decodeMessage("bad"));
assert.throws(()=>decodeMessage(JSON.stringify({id:1,body:{x:"x".repeat(12001)}})));
for(const n of [2,3,4]){
 let now=100000;const qa=new QaRooms({clock:()=>now});
 let serial=0;const ask=(body)=>{const id=++serial,r=reply(qa,JSON.stringify({id,body}));assert.equal(r.id,id);assert.equal(r.status,200,JSON.stringify(r.data));return r.data;};
 assert.equal(ask({op:"list"}).servers.length,3);
 const a=ask({op:"enter",room:"GDGS22",nickname:"QA0",layoutRevision:4});
 const room=a.snapshot.room,tokens=[a.token];assert.equal(room,"GDGS22");
 for(let i=1;i<n;i++)tokens.push(ask({op:"enter",room,nickname:"QA"+i,layoutRevision:4}).token);
 assert.equal(ask({op:"list"}).servers[0].count,n);
 const cmd=(i,op,extra={})=>ask({op,room,token:tokens[i],...extra});
 cmd(0,"difficulty",{level:"normal"});cmd(0,"start");for(let i=0;i<n;i++)cmd(i,"ready");
 const initial=cmd(0,"sync").snapshot;assert.equal(initial.phase,"playing");
 for(let k=1;k<=10;k++){now+=100;for(let i=0;i<n;i++){const s=cmd(i,"sync",{input:{keys:i===0?["KeyW"]:[],yaw:0,pitch:0},inputSeq:k}).snapshot;assert.equal(s.players.length,n);assert.equal(s.phase,"playing");}}
 const after=cmd(0,"sync").snapshot;
 assert.ok(Math.hypot(after.self.x-initial.self.x,after.self.z-initial.self.z)>0.1,"worker moved");
 assert.equal(reply(qa,JSON.stringify({id:999,body:{op:"sync",room,token:"0".repeat(48)}})).status,401);
 assert.equal(reply(qa,JSON.stringify({id:999,body:{op:"start",room,token:tokens[0],sectorX:true}})).status,403);
 for(let i=n-1;i>=0;i--)assert.equal(cmd(i,"leave").left,true);
 assert.equal(ask({op:"list"}).servers[0].count,0);
 console.log("PASS isolated QA",n,"players: list, enter, difficulty, start, ready, movement, auth, leave");
}
