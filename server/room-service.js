import {serverQa,qaTimed} from './qa-net-metrics.js';
import {requestTeamChat} from './team-chat.js';
import {xHostAuthorized,productionRoomKey} from './sector-x-access.js';
import {serializeXRoom} from './sector-x-room.js';
import {selectSectorX,buildSectorXTransfer,commitSectorXScript} from './sector-x-handoff.js';
import {randomBytes} from 'node:crypto';
import {createSyncEngine} from './room-sync.js';
import {normalizeNickname} from '../dist/nickname.js';
import {PUBLIC_SERVERS,publicServer,publicStatus} from '../dist/public-servers.js';
import {createRoom,operateRoom,snapshot,roomCode,RoomError,serializeRoom,ROOM_TTL} from './room-core.js';
const rooms=new Map(),MAX_ROOMS=100;
const env=()=>({url:process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL,token:process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN});
async function redis(config,cmd){
 const res=await fetch(config.url.replace(/\/$/,''),{method:'POST',headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},body:JSON.stringify(cmd),signal:AbortSignal.timeout(4000)});
 if(!res.ok)throw new RoomError('협동 저장 서버 연결에 실패했습니다.',503);
 const data=await res.json();if(data.error)throw new RoomError('협동 저장 서버 처리 오류입니다.',503);return data.result;
}
// Operator-requested reset of server 01 only; previous tokens remain invalid.
// Old room data expires naturally; servers 02/03 retain their original keys.
export const roomStorageKey=(code,environment='production')=>(environment==='preview'?'gdg:preview:coop:':'gdg:coop:')+(code==='GDGS22'?'v2':'v1')+':'+code;
export const runtimeRoomStorageKey=code=>roomStorageKey(code,process.env.VERCEL_ENV);
const key=runtimeRoomStorageKey;
const release="if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) else return 0 end";
const acquire="if not redis.call('SET',KEYS[1],ARGV[1],'NX','PX',ARGV[2]) then return {0} end; return {1,redis.call('GET',KEYS[2]) or ''}";
const commit="if redis.call('GET',KEYS[1])~=ARGV[1] then return 0 end; redis.call('SET',KEYS[2],ARGV[2],'EX',ARGV[3]); redis.call('DEL',KEYS[1]); return 1";
const cas="local current=redis.call('GET',KEYS[2]); if not current then return {3} end; if redis.call('EXISTS',KEYS[1])==1 then return {0,current} end; if current~=ARGV[1] then return {2,current} end; redis.call('SET',KEYS[2],ARGV[2],'EX',ARGV[3]); return {1}";
const syncEngine=createSyncEngine({qaScope:'standard',
 read:({config,stateKey})=>redis(config,['GET',stateKey]),
 compare:({config,stateKey,lockKey},previous,next)=>redis(config,['EVAL',cas,2,lockKey,stateKey,previous,next,ROOM_TTL]),
 operate:operateRoom,serialize:serializeRoom,error:(m,s)=>new RoomError(m,s)
});
const cacheKey=(config,stateKey)=>config.url+'|'+stateKey;
async function durable(config,body){
 let now=Date.now();
 if(body.op==='list'){
  const values=await redis(config,['MGET',...PUBLIC_SERVERS.map(s=>key(s.id))]);
  return {servers:PUBLIC_SERVERS.map((s,i)=>publicStatus(s.id,values[i]?JSON.parse(values[i]):null,now))};
 }
 if(body.op==='create'){
  for(let n=0;n<5;n++){
   const code=roomCode();if(publicServer(code))continue;const {room,player}=createRoom(code,now,body.nickname,body.layoutRevision);
   const raw=serializeRoom(room);if(await redis(config,['SET',key(code),raw,'NX','EX',ROOM_TTL])){syncEngine.remember(cacheKey(config,key(code)),raw);return {token:player.token,snapshot:snapshot(room,player)};}
  }throw new RoomError('방 생성에 실패했습니다.',503);
 }
 const code=String(body.room||'').toUpperCase();
 if(!/^[A-Z2-9]{6}$/.test(code))throw new RoomError('6자리 방 코드를 입력하세요.');
 if(body.op==='enter'&&!publicServer(code))throw new RoomError('공개 서버를 찾을 수 없습니다.',404);
 const stateKey=key(code),lockKey=stateKey+':lock',token=randomBytes(16).toString('hex');
 if(body.op==='sync')return syncEngine.sync(cacheKey(config,stateKey),{config,stateKey,lockKey},body);
 const locked=await redis(config,['EVAL',acquire,2,lockKey,stateKey,token,8000]);
 if(!Array.isArray(locked)||Number(locked[0])!==1)throw new RoomError('방 상태 동기화 중입니다. 다시 시도하세요.',423);
 let committed=false;
 try{
  const value=locked[1];let room=value?JSON.parse(value):null,result;
  now=Math.max(Date.now(),room?.lastTick??0);
  if(body.op==='enter'){
   const status=publicStatus(code,room,now);
   if(!status.joinable)throw new RoomError(status.count>=4?'서버가 가득 찼습니다.':'이미 근무가 진행 중입니다.',409);
   if(status.phase==='empty'){const created=createRoom(code,now,body.nickname,body.layoutRevision);room=created.room;result={token:created.player.token,snapshot:snapshot(room,created.player)};}
   else result=operateRoom(room,{op:'join',nickname:body.nickname,layoutRevision:body.layoutRevision},now);
  }else{
   if(!room)throw new RoomError('방을 찾을 수 없습니다.',404);
   const bossOperation=body.op==='sectorSelect'||(body.op==='start'&&(body.sectorX===true||room.sectorXSelected===room.host&&!!room.host||room.phase==='sector-x'));
   if(bossOperation){
    const p=Object.values(room.players).find(p=>p.token===body.token);
    if(!p)throw new RoomError('방 연결이 만료되었습니다.',401);
    if(body.op==='start'&&room.phase==='sector-x'){result={snapshot:snapshot(room,p)};}
    else{
     if(process.env.VERCEL_ENV!=='production'||process.env.SECTOR_X_COOP_DISABLED==='1')throw new RoomError('운영 보스 모드 인증이 필요합니다.',403);
     operateRoom(room,{op:'sync',token:body.token},now);
     const authorized=await xHostAuthorized(body,cmd=>redis(config,cmd),true);
     if(body.op==='sectorSelect'){const selected=selectSectorX(room,body.token,authorized);result={snapshot:snapshot(room,selected)};}
     else{
      const x=buildSectorXTransfer(room,body.token,authorized,randomBytes(4).toString('hex').toUpperCase(),now);
      room.shared.stateless=true;const raw=serializeRoom(room);
      const outcome=Number(await redis(config,['EVAL',commitSectorXScript,3,lockKey,stateKey,productionRoomKey,token,raw,serializeXRoom(x),now,ROOM_TTL]));
      if(outcome!==1)throw new RoomError(outcome===0?'다른 운영자 보스방이 진행 중입니다.':'방 상태 동기화 중입니다. 다시 시도하세요.',outcome===0?409:423);
      committed=true;syncEngine.remember(cacheKey(config,stateKey),raw);return {snapshot:snapshot(room,p)};
     }
    }
   }else result=operateRoom(room,body,now);
  }
  room.shared.stateless=true;
  const raw=serializeRoom(room);if(!await redis(config,['EVAL',commit,2,lockKey,stateKey,token,raw,ROOM_TTL]))throw new RoomError('방 상태 동기화 중입니다.',423);
  committed=true;syncEngine.remember(cacheKey(config,stateKey),raw);return result;
 }finally{if(!committed){try{await redis(config,['EVAL',release,1,lockKey,token]);}catch{}}}
}
function memory(body){
 const now=Date.now();
 for(const [code,room] of rooms)if(now-room.updatedAt>ROOM_TTL*1000||room.phase==='closed')rooms.delete(code);
 if(body.op==='list')return {servers:PUBLIC_SERVERS.map(s=>publicStatus(s.id,rooms.get(s.id),now))};
 if(body.op==='create'){
  if(rooms.size>=MAX_ROOMS)throw new RoomError('현재 서버의 방 수가 가득 찼습니다.',503);
  let code;do{code=roomCode();}while(rooms.has(code)||publicServer(code));
  const {room,player}=createRoom(code,now,body.nickname,body.layoutRevision);rooms.set(code,room);return {token:player.token,snapshot:snapshot(room,player)};
 }
 const code=String(body.room||'').toUpperCase();
 if(body.op==='enter'){
  if(!publicServer(code))throw new RoomError('공개 서버를 찾을 수 없습니다.',404);
  const room=rooms.get(code),status=publicStatus(code,room,now);
  if(!status.joinable)throw new RoomError(status.count>=4?'서버가 가득 찼습니다.':'이미 근무가 진행 중입니다.',409);
  if(status.phase==='empty'){const {room,player}=createRoom(code,now,body.nickname,body.layoutRevision);rooms.set(code,room);return {token:player.token,snapshot:snapshot(room,player)};}
  return operateRoom(room,{op:'join',nickname:body.nickname,layoutRevision:body.layoutRevision},now);
 }
 return operateRoom(rooms.get(code),body,now);
}
export function roomRequest(body,opts){
 return serverQa?qaTimed('standard','requestMs',async()=>{try{return await roomRequestImpl(body,opts);}catch(error){serverQa.add('standard','errors',1);throw error;}}):roomRequestImpl(body,opts);
}
async function roomRequestImpl(body,{allowMemory=false}={}){
 if(!body||typeof body!=='object'||Array.isArray(body)||!['create','join','enter','list','sync','start','ready','difficulty','sectorSelect','leave','health'].includes(body.op))throw new RoomError('잘못된 요청입니다.');
 if(body.op==='enter'&&!normalizeNickname(body.nickname))throw new RoomError('닉네임을 2~12자로 입력하세요.');
 const config=env(),configured=!!(config.url&&config.token);
 if(body.op==='health'){
  if(configured){try{const pong=await redis(config,['PING']);return {online:pong==='PONG',storage:'redis',maxPlayers:4,netRevision:6,region:process.env.VERCEL_REGION||null};}catch{return {online:false,storage:'redis',maxPlayers:4,netRevision:6,region:process.env.VERCEL_REGION||null};}}
  return {online:allowMemory,storage:allowMemory?'memory':'unconfigured',maxPlayers:4,region:process.env.VERCEL_REGION||null};
 }
 if(!configured&&!allowMemory)throw new RoomError('협동 서버의 공유 저장소가 아직 연결되지 않았습니다. 싱글플레이는 정상 이용할 수 있습니다.',503);
 if(!['create','join','enter','list'].includes(body.op)&&(typeof body.token!=='string'||body.token.length!==48))throw new RoomError('잘못된 입장 인증입니다.',401);
 if(!configured&&(body.op==='sectorSelect'||body.sectorX===true))throw new RoomError('운영 보스 모드 인증이 필요합니다.',403);
 return configured?durable(config,body):memory(body);
}

export async function roomChatRequest(body){const config=env();if(!config.url||!config.token)throw new RoomError('팀 채팅 저장소를 사용할 수 없습니다.',503);return requestTeamChat(body,{redis:cmd=>redis(config,cmd),key:runtimeRoomStorageKey,error:(m,s)=>new RoomError(m,s)});}
