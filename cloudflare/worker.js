import {DurableObject} from "cloudflare:workers";
import {QaRooms,authorized,reply} from "./qa-room.js";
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
 constructor(ctx,env){super(ctx,env);this.engine=new QaRooms();this.sockets=new Set();}
 async fetch(req){
  const path=new URL(req.url).pathname;
  if(path==="/health")return json({online:false,qaBinding:true,storage:"durable-object",mode:"isolated-qa",netRevision:6,transport:["http","websocket"],qaProtocol:2});
  if(path==="/test/ws"){
   if(req.headers.get("Upgrade")?.toLowerCase()!=="websocket")return fail("Upgrade required",426);
   if(this.sockets.size>=8)return fail("QA connection limit",429);
   // Standard WebSocket API intentionally retains in-memory state during QA.
   // No production durability guarantee or hibernation is claimed.
   const pair=new WebSocketPair(),client=pair[0],server=pair[1];
   server.accept();this.sockets.add(server);
   let count=0,windowStart=Date.now(),closed=false;
   const cleanup=()=>{if(closed)return;closed=true;this.sockets.delete(server);};
   server.addEventListener("message",event=>{
    const now=Date.now();if(now-windowStart>=1000){windowStart=now;count=0;}
    if(++count>40){try{server.close(1008,"QA rate limit");}finally{cleanup();}return;}
    if(typeof event.data!=="string"||event.data.length>12000){try{server.close(1009,"QA message limit");}finally{cleanup();}return;}
    try{server.send(JSON.stringify(reply(this.engine,event.data)));}catch{try{server.close(1011,"QA response error");}finally{cleanup();}}
   });
   server.addEventListener("close",cleanup);server.addEventListener("error",()=>{try{server.close(1011,"QA socket error");}catch{}finally{cleanup();}});
   return new Response(null,{status:101,webSocket:client});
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
 if(!((path==="/test/room"&&req.method==="POST")||(path==="/test/ws"&&req.method==="GET")))return fail("Not found",404);
 if(!env.QA_ACCESS_TOKEN||env.QA_ACCESS_TOKEN.length<32)return fail("QA disabled",503);
 if(!authorized(req.headers.get("Authorization"),env.QA_ACCESS_TOKEN))return fail("Unauthorized",401);
 return qa().fetch(req);
}};
