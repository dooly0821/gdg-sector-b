import {DurableObject} from "cloudflare:workers";
import {QaRooms,authorized,reply} from "./qa-room.js";
import {DurableQaState,durableReply} from "./durable-qa.js";
const json=(b,status=200)=>Response.json(b,{status,headers:{"Cache-Control":"no-store"}});
const fail=(error,status)=>json({error},status);
async function readBody(req){
 const reader=req.body?.getReader();if(!reader)throw Object.assign(new Error("Missing body"),{status:400});
 const chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>12000){await reader.cancel();throw Object.assign(new Error("Request too large"),{status:413});}chunks.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}
 try{return JSON.parse(new TextDecoder().decode(bytes));}catch{throw Object.assign(new Error("Invalid JSON"),{status:400});}
}
export class PrivateRooms extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.ctx=ctx;this.engine=new QaRooms();this.sockets=new Set();}
 async fetch(req){
  const path=new URL(req.url).pathname;
  if(path==="/health")return json({online:false,qaBinding:true,storage:"durable-object",mode:"isolated-qa",netRevision:6,transport:["http","websocket"],qaProtocol:2});
  if(path==="/test/ws"||path==="/test/probe-v1"){
   const probe=path==="/test/probe-v1";
   if(probe){
    if(Date.now()>=Date.parse("2026-12-07T03:00:00Z"))return fail("Probe expired",410);
    if(req.headers.get("Upgrade")?.toLowerCase()!=="websocket")return fail("Upgrade required",426);
    // Persist admission, not game state: exactly six sockets across all restarts.
    const admitted=await this.ctx.storage.transaction(async tx=>{const count=(await tx.get("probe-v1-admissions"))??0;if(count>=6)return false;await tx.put("probe-v1-admissions",count+1);return true;});
    if(!admitted)return fail("Probe used",410);
   }
   if(req.headers.get("Upgrade")?.toLowerCase()!=="websocket")return fail("Upgrade required",426);
   if(this.sockets.size>=8)return fail("QA connection limit",429);
   // Standard WebSocket API intentionally retains in-memory state during QA.
   // No production durability guarantee or hibernation is claimed.
   const pair=new WebSocketPair(),client=pair[0],server=pair[1];
   server.accept();this.sockets.add(server);
   let count=0,total=0,windowStart=Date.now(),closed=false;
   const cleanup=()=>{if(closed)return;closed=true;this.sockets.delete(server);};
   server.addEventListener("message",event=>{
    const now=Date.now();if(now-windowStart>=1000){windowStart=now;count=0;}
    if(++count>40||(probe&&++total>40)){try{server.close(1008,"QA rate limit");}finally{cleanup();}return;}
    if(typeof event.data!=="string"||event.data.length>12000){try{server.close(1009,"QA message limit");}finally{cleanup();}return;}
    try{server.send(JSON.stringify(reply(this.engine,event.data)));}catch{try{server.close(1011,"QA response error");}finally{cleanup();}}
   });
   server.addEventListener("close",cleanup);server.addEventListener("error",()=>{try{server.close(1011,"QA socket error");}catch{}finally{cleanup();}});
   return new Response(null,{status:101,webSocket:client,...(probe?{headers:{"Sec-WebSocket-Protocol":"gdg-qa-v1"}}:{})});
  }
  if(path!=="/test/room"||req.method!=="POST")return fail("Not found",404);
  try{return json(this.engine.request(await readBody(req)));}
  catch(e){return fail(e.status?e.message:"QA server error",e.status||500);}
 }
}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname;
 if(path==="/api/room")return json({online:false,storage:"durable-object",storageIssue:"qa-only",maxPlayers:4},503);
 const qa=()=>env.QA_ROOMS.get(env.QA_ROOMS.idFromName("isolated-qa-v1"));
 if(path==="/health"&&req.method==="GET")return qa().fetch(req);
 if(path==="/test/persist-probe-v2"&&req.method==="GET"){
  if(Date.now()>=Date.parse("2026-12-07T03:00:00Z"))return fail("Probe expired",410);
  const parts=(req.headers.get("Sec-WebSocket-Protocol")??"").split(",").map(x=>x.trim());
  if(parts.length!==3||parts[0]!=="gdg-persist-v2"||! /^[a-f0-9]{64}$/.test(parts[1])||!["qa-host","qa-peer"].includes(parts[2]))return fail("Unauthorized",401);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(parts[1]))),x=>x.toString(16).padStart(2,"0")).join("");
  if(hash!=="c0961e43c8e114874df77910b6d1f76f2e08161224a62988840a67e8d4d1c56a")return fail("Unauthorized",401);
  const headers=new Headers(req.headers);headers.set("x-gdg-qa-operator",parts[2]==="qa-host"?"1":"0");
  headers.set("Sec-WebSocket-Protocol","gdg-persist-v2");
  return env.PERSISTED_QA.get(env.PERSISTED_QA.idFromName("isolated-persist-probe-v2")).fetch(new Request(req,{headers}));
 }
 if(path==="/test/durable-health"&&req.method==="GET")return env.PERSISTED_QA.get(env.PERSISTED_QA.idFromName("isolated-persist-v1")).fetch(req);
 if(path==="/test/durable/ws"&&req.method==="GET"){
  const credential=req.headers.get("Authorization"),user=authorized(credential,env.QA_ACCESS_TOKEN),operator=authorized(credential,env.QA_OPERATOR_TOKEN);
  if(!user&&!operator)return fail("Unauthorized",401);
  const headers=new Headers(req.headers);headers.delete("x-gdg-qa-operator");headers.set("x-gdg-qa-operator",operator?"1":"0");headers.delete("Authorization");
  return env.PERSISTED_QA.get(env.PERSISTED_QA.idFromName("isolated-persist-v1")).fetch(new Request(req,{headers}));
 }
 if(path==="/test/probe-v1"&&req.method==="GET"){
  if(Date.now()>=Date.parse("2026-12-07T03:00:00Z"))return fail("Probe expired",410);
  const parts=(req.headers.get("Sec-WebSocket-Protocol")??"").split(",").map(x=>x.trim());
  if(parts.length!==2||parts[0]!=="gdg-qa-v1"||! /^[a-f0-9]{64}$/.test(parts[1]))return fail("Unauthorized",401);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(parts[1]))),x=>x.toString(16).padStart(2,"0")).join("");
  if(hash!=="c0961e43c8e114874df77910b6d1f76f2e08161224a62988840a67e8d4d1c56a")return fail("Unauthorized",401);
  return env.QA_ROOMS.get(env.QA_ROOMS.idFromName("isolated-live-probe-v1")).fetch(req);
 }
 if(!((path==="/test/room"&&req.method==="POST")||(path==="/test/ws"&&req.method==="GET")))return fail("Not found",404);
 if(!env.QA_ACCESS_TOKEN||env.QA_ACCESS_TOKEN.length<32)return fail("QA disabled",503);
 if(!authorized(req.headers.get("Authorization"),env.QA_ACCESS_TOKEN))return fail("Unauthorized",401);
 return qa().fetch(req);
}};

// Independent QA namespace. Production paths remain unavailable until explicit
// migration, real account verification and release approval.
export class PersistedQaRooms extends DurableObject{
 constructor(ctx,env){
  super(ctx,env);this.ctx=ctx;
  const sql=ctx.storage.sql;
  sql.exec("CREATE TABLE IF NOT EXISTS room_state (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL)");
  this.engine=new DurableQaState({
   read:()=>{const rows=sql.exec("SELECT payload FROM room_state WHERE id=1").toArray();return rows.length?JSON.parse(rows[0].payload):null;},
   write:payload=>sql.exec("INSERT INTO room_state(id,payload) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",payload)
  });
 }
 async fetch(req){
  const path=new URL(req.url).pathname;
  if(path==="/test/durable-health")return json({online:false,mode:"isolated-persistence-qa",storage:"sqlite",qaProtocol:3});
  const probe=path==="/test/persist-probe-v2";
  if((!probe&&path!=="/test/durable/ws")||req.headers.get("Upgrade")?.toLowerCase()!=="websocket")return fail("Upgrade required",426);
  if(probe){
   if(Date.now()>=Date.parse("2026-12-07T03:00:00Z"))return fail("Probe expired",410);
   const sql=this.ctx.storage.sql;
   sql.exec("CREATE TABLE IF NOT EXISTS probe_admissions (id INTEGER PRIMARY KEY CHECK(id=1), n INTEGER NOT NULL)");
   const allowed=this.ctx.storage.transactionSync(()=>{const n=sql.exec("SELECT n FROM probe_admissions WHERE id=1").toArray()[0]?.n??0;if(n>=9)return false;sql.exec("INSERT INTO probe_admissions(id,n) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET n=excluded.n",n+1);return true;});
   if(!allowed)return fail("Probe used",410);
  }
  if(this.ctx.getWebSockets().length>=8)return fail("QA connection limit",429);
  const pair=new WebSocketPair();
  this.ctx.acceptWebSocket(pair[1]);
  // Worker overwrites this internal marker after verifying the separate
  // QA operator secret; client input cannot elevate its own privileges.
  pair[1].serializeAttachment({operator:req.headers.get("x-gdg-qa-operator")==="1",window:0,count:0,probe,total:0});
  return new Response(null,{status:101,webSocket:pair[0],...(probe?{headers:{"Sec-WebSocket-Protocol":"gdg-persist-v2"}}:{})});
 }
 webSocketMessage(ws,message){
  const a=ws.deserializeAttachment()??{},now=Date.now(),window=Math.floor(now/1000);
  a.count=a.window===window?(a.count??0)+1:1;a.window=window;
  a.total=(a.total??0)+1;
  if(a.count>40||(a.probe&&a.total>32)||typeof message!=="string"||message.length>12000){ws.close(1008,"QA limit");return;}
  ws.serializeAttachment(a);
  // Force a reload from real SQLite before every probe operation; this tests
  // serialization continuity rather than claiming actual platform eviction.
  if(a.probe)this.engine.reload();
  ws.send(JSON.stringify(durableReply(this.engine,message,{operator:a.operator===true})));
 }
 webSocketClose(ws,code,reason){try{ws.close(code===1006?1000:code,reason);}catch{}}
 webSocketError(ws){try{ws.close(1011,"QA error");}catch{}}
}
