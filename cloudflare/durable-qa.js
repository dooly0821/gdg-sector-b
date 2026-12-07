import {QaRooms,decodeMessage} from "./qa-room.js";
import {serializeRoom} from "../server/room-core.js";
import {randomBytes} from "node:crypto";
import {createXRoom,operateXRoom,serializeXRoom,xSnapshot} from "../server/sector-x-room.js";
import {checkedXOperation} from "../server/sector-x-access.js";
const fail=(message,status)=>Object.assign(new Error(message),{status});
const DAY=86400000;
// A synchronous store commits each successful mutation before its ACK. The
// single-row store is a bounded QA candidate, not a multi-tenant production database.
export class DurableQaState {
 constructor(store,{clock=Date.now,writeLimit=80000}={}){
  this.store=store;this.clock=clock;this.writeLimit=writeLimit;this.reload();
 }
 reload(){
  const saved=this.store.read();
  this.normal=new QaRooms({clock:this.clock});
  this.normal.rooms=new Map(saved?.normal??[]);
  this.boss=saved?.boss??null;
  this.day=saved?.day??-1;this.writes=saved?.writes??0;
 }
 encode(day=this.day,writes=this.writes){
  return JSON.stringify({day,writes,normal:[...this.normal.rooms].map(([code,r])=>[code,JSON.parse(serializeRoom(r))]),boss:this.boss?JSON.parse(serializeXRoom(this.boss)):null});
 }
 bossRequest(b,operator){
  if(!b||typeof b!=="object"||!["config","create","join","start","ready","status","sync","leave"].includes(b.op))throw fail("Invalid boss operation",400);
  if(b.op==="config")return {production:false,operatorOnly:true,maxPlayers:4};
  const now=this.clock();
  if(this.boss&&now-this.boss.lastTick>300000)this.boss=null;
  if(b.op==="create"){
   if(!operator)throw fail("Operator authorization required",403);
   if(this.boss&&!["closed","failed","complete"].includes(this.boss.phase))throw fail("Boss room exists",409);
   const {room,player}=createXRoom(randomBytes(4).toString("hex").toUpperCase(),now,b.nickname);
   this.boss=room;return {token:player.token,snapshot:xSnapshot(room,player)};
  }
  if(!this.boss)throw fail("Room not found",404);
  if(typeof b.room!=="string"||!/^[A-F0-9]{8}$/.test(b.room))throw fail("Invalid room",400);
  if(b.op!=="join"&&(typeof b.token!=="string"||!/^[a-f0-9]{48}$/.test(b.token)))throw fail("Invalid token",401);
  if(b.op==="sync"&&(!Array.isArray(b.frames)||b.frames.length>48||!Number.isSafeInteger(b.seq)||b.seq<1))throw fail("Invalid frames",400);
  const result=checkedXOperation(this.boss,b,now,operator,operateXRoom);
  if(this.boss.phase==="closed")this.boss=null;
  return result;
 }
 request(channel,b,{operator=false}={}){
  const now=this.clock(),day=Math.floor(now/DAY),writes=this.day===day?this.writes:0;
  if(channel==="normal"&&b?.op==="list")return this.normal.request(b);
  if(channel==="boss"&&b?.op==="config")return this.bossRequest(b,false);
  if(channel!=="normal"&&channel!=="boss")throw fail("Invalid channel",400);
  if(writes>=this.writeLimit)throw fail("Daily QA storage budget exhausted",429);
  try{
   const value=channel==="normal"?this.normal.request(b):this.bossRequest(b,operator);
   const detached=JSON.parse(JSON.stringify(value));
   this.store.write(this.encode(day,writes+1));
   this.day=day;this.writes=writes+1;
   return detached;
  }catch(e){
   // Restore exactly the last committed state even when a rejected command
   // partially mutated the engine before throwing.
   this.reload();throw e;
  }
 }
}
export function durableReply(engine,raw,{operator=false}={}){
 let id=null;
 try{const frame=decodeMessage(raw);id=frame.id;return {id,status:200,data:engine.request(frame.channel??"normal",frame.body,{operator})};}
 catch(e){return {id,status:e.status||503,data:{error:e.status?e.message:"Durable storage unavailable"}};}
}
