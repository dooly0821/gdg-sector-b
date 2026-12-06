import { DurableObject } from "cloudflare:workers";
import { createRoom, operateRoom, snapshot, roomCode } from "../server/room-core.js";
import { publicServer } from "../dist/public-servers.js";
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const fail=(message,status)=>json({error:message},status);
const operations=new Set(["create","join","start","ready","sync","difficulty","leave"]);
async function readBody(req){
 const reader=req.body?.getReader();if(!reader)throw Object.assign(new Error("Missing body"),{status:400});
 const chunks=[];let bytes=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>12000){await reader.cancel();throw Object.assign(new Error("Request too large"),{status:413});}chunks.push(value);}}finally{reader.releaseLock();}
 const data=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.length;}
 try{return JSON.parse(new TextDecoder().decode(data));}catch{throw Object.assign(new Error("Invalid JSON"),{status:400});}
}
export class PrivateRooms extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.rooms=new Map();}
 async fetch(req){
  const path=new URL(req.url).pathname;
  if(path==="/health")return json({online:false,qaBinding:true,storage:"durable-object",mode:"isolated-qa",netRevision:6});
  if(path!=="/test/room"||req.method!=="POST")return fail("Not found",404);
  try{
   const body=await readBody(req);if(!body||typeof body!=="object"||!operations.has(body.op))return fail("Invalid operation",400);
   if(body.sectorX===true)return fail("Boss migration not enabled",403);
   const now=Date.now();for(const [code,room] of this.rooms)if(room.phase==="closed"||now-room.updatedAt>300000)this.rooms.delete(code);
   if(body.op==="create"){
    if(this.rooms.size>=2)return fail("QA room limit",409);
    let code;do{code=roomCode();}while(publicServer(code)||this.rooms.has(code));
    const {room,player}=createRoom(code,now,body.nickname,body.layoutRevision);this.rooms.set(code,room);
    return json({token:player.token,snapshot:snapshot(room,player)});
   }
   const code=String(body.room??"").toUpperCase();
   if(!/^[A-Z2-9]{6}$/.test(code)||publicServer(code))return fail("Private QA rooms only",400);
   if(body.op!=="join"&&(typeof body.token!=="string"||!/^[a-f0-9]{48}$/.test(body.token)))return fail("Invalid room token",401);
   const room=this.rooms.get(code);if(!room)return fail("Room not found",404);
   const result=operateRoom(room,body,now);if(room.phase==="closed")this.rooms.delete(code);
   if(result.snapshot){result.snapshot.serverReceived=now;result.snapshot.serverSent=Date.now();}
   return json(result);
  }catch(e){return fail(e.status?e.message:"QA server error",e.status||500);}
 }
}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname;
 if(path==="/api/room")return json({online:false,storage:"durable-object",storageIssue:"qa-only",maxPlayers:4},503);
 if(path==="/health"&&req.method==="GET")return env.QA_ROOMS.get(env.QA_ROOMS.idFromName("isolated-qa-v1")).fetch(req);
 if(path!=="/test/room"||req.method!=="POST")return fail("Not found",404);
 if(!env.QA_ACCESS_TOKEN||env.QA_ACCESS_TOKEN.length<32)return fail("QA disabled",503);
 if(req.headers.get("Authorization")!=="Bearer "+env.QA_ACCESS_TOKEN)return fail("Unauthorized",401);
 return env.QA_ROOMS.get(env.QA_ROOMS.idFromName("isolated-qa-v1")).fetch(req);
}};
