import {createRoom,operateRoom,snapshot,roomCode} from "../server/room-core.js";
import {PUBLIC_SERVERS,publicServer,publicStatus} from "../dist/public-servers.js";
import {normalizeNickname} from "../dist/nickname.js";
const ops=new Set(["create","enter","list","join","start","ready","sync","difficulty","leave"]);
const err=(message,status=400)=>Object.assign(new Error(message),{status});
export class QaRooms {
 constructor({clock=Date.now}={}){this.clock=clock;this.rooms=new Map();}
 request(b){
  if(!b||typeof b!=="object"||Array.isArray(b)||!ops.has(b.op))throw err("Invalid operation");
  if(b.sectorX===true)throw err("Boss migration not enabled",403);
  const now=this.clock();
  for(const [code,r] of this.rooms)if(r.phase==="closed"||now-r.updatedAt>300000)this.rooms.delete(code);
  if(b.op==="list")return {servers:PUBLIC_SERVERS.map(s=>publicStatus(s.id,this.rooms.get(s.id),now))};
  const code=String(b.room??"").toUpperCase();
  const make=(id)=>{
   if(this.rooms.size>=5)throw err("QA room limit",409);
   const {room,player}=createRoom(id,now,b.nickname,b.layoutRevision);
   this.rooms.set(id,room);return {token:player.token,snapshot:snapshot(room,player)};
  };
  let result;
  if(b.op==="create"){
   let id;do{id=roomCode();}while(publicServer(id)||this.rooms.has(id));result=make(id);
  }else if(b.op==="enter"){
   if(!publicServer(code))throw err("Public QA slot not found",404);
   if(!normalizeNickname(b.nickname))throw err("Invalid nickname");
   const room=this.rooms.get(code),status=publicStatus(code,room,now);
   if(!status.joinable)throw err("QA slot unavailable",409);
   if(status.phase==="empty"){this.rooms.delete(code);result=make(code);}
   else result=operateRoom(room,{op:"join",nickname:b.nickname,layoutRevision:b.layoutRevision},now);
  }else{
   if(!/^[A-Z2-9]{6}$/.test(code))throw err("Invalid room");
   if(b.op!=="join"&&(typeof b.token!=="string"||!/^[a-f0-9]{48}$/.test(b.token)))throw err("Invalid room token",401);
   const room=this.rooms.get(code);if(!room)throw err("Room not found",404);
   result=operateRoom(room,b,now);if(room.phase==="closed")this.rooms.delete(code);
  }
  if(result.snapshot){result.snapshot.serverReceived=now;result.snapshot.serverSent=this.clock();}
  // Detach result from mutable simulation state before the next operation.
  return JSON.parse(JSON.stringify(result));
 }
}
export function authorized(header,token){return typeof token==="string"&&token.length>=32&&header==="Bearer "+token;}
export function decodeMessage(raw){
 if(typeof raw!=="string"||new TextEncoder().encode(raw).byteLength>12000)throw err("Invalid message",413);
 let frame;try{frame=JSON.parse(raw);}catch{throw err("Invalid JSON");}
 if(!frame||!Number.isSafeInteger(frame.id)||frame.id<1||!frame.body||typeof frame.body!=="object")throw err("Invalid frame");
 return frame;
}
export function reply(engine,raw){
 let id=null;
 try{const frame=decodeMessage(raw);id=frame.id;return {id,status:200,data:engine.request(frame.body)};}
 catch(e){return {id,status:e.status||500,data:{error:e.status?e.message:"QA server error"}};}
}
