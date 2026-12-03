// Transfer the authenticated lobby as a single Redis transaction. Never expose other players' tokens.
import {createXRoom,operateXRoom} from './sector-x-room.js';
export const commitSectorXScript="if redis.call('GET',KEYS[1])~=ARGV[1] then return -1 end; local old=redis.call('GET',KEYS[3]); if old then local r=cjson.decode(old); if r.phase~='closed' and r.phase~='failed' and r.phase~='complete' and tonumber(ARGV[4])-r.lastTick<90000 then return 0 end end; redis.call('SET',KEYS[3],ARGV[3],'EX',ARGV[5]); redis.call('SET',KEYS[2],ARGV[2],'EX',ARGV[5]); redis.call('DEL',KEYS[1]); return 1";
const fail=(message,status)=>{throw Object.assign(new Error(message),{status});};
export function selectSectorX(room,token,authorized){
 const p=Object.values(room.players).find(p=>p.token===token);
 if(!p)fail('방 연결이 만료되었습니다.',401);
 if(room.phase!=='lobby')fail('대기실에서만 선택할 수 있습니다.',409);
 if(room.host!==p.id||!authorized)fail('운영자 방장만 SECTOR X를 선택할 수 있습니다.',403);
 room.sectorXSelected=p.id;
 return p;
}
export function buildSectorXTransfer(room,token,authorized,code,now){
 const host=Object.values(room.players).find(p=>p.token===token);
 if(!host||room.host!==host.id||room.sectorXSelected!==host.id||!authorized)fail('운영자 방장 인증이 필요합니다.',403);
 if(room.phase!=='lobby')fail('이미 근무가 시작되었습니다.',409);
 const team=Object.values(room.players).filter(p=>p.id!==host.id).sort((a,b)=>a.slot-b.slot);
 if(team.length<1||team.length>3)fail('최소 2명, 최대 4명이 필요합니다.',409);
 const {room:x,player:h}=createXRoom(code,now,host.name);
 h.token=host.token;
 for(const member of team){
  const joined=operateXRoom(x,{op:'join',nickname:member.name},now);
  x.players[joined.snapshot.you].token=member.token;
 }
 operateXRoom(x,{op:'start',token:host.token},now,true);
 room.phase='sector-x';room.sectorXRoom=code;room.lastTick=now;
 return x;
}
