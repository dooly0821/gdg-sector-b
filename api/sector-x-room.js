import {serverQa,qaTimed} from '../server/qa-net-metrics.js';
import {randomBytes} from 'node:crypto';
import {xHostAuthorized,xRoomKey,productionCreateScript,checkedXOperation} from '../server/sector-x-access.js';
import {createSyncEngine} from '../server/room-sync.js';
import {createXRoom,operateXRoom,xSnapshot,serializeXRoom} from '../server/sector-x-room.js';
const fail=(m,status)=>{throw Object.assign(new Error(m),{status});};
const ttl=7200;
// Operator-hosted production beta, separate room namespace; preview remains independent.
const cas="local v=redis.call('GET',KEYS[1]); if not v or v~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3]);return 1";
const syncCas="local v=redis.call('GET',KEYS[1]); if not v then return {3} end; if v~=ARGV[1] then return {2,v} end; redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3]);return {1}";
const engine=createSyncEngine({qaScope:'boss',read:({redis,key})=>redis(['GET',key]),compare:({redis,key},old,next)=>redis(['EVAL',syncCas,1,key,old,next,ttl]),operate:(room,body,now)=>checkedXOperation(room,body,now,false,operateXRoom),serialize:serializeXRoom,error:(message,status)=>Object.assign(new Error(message),{status})});
export default function handler(req,res){
 return serverQa?qaTimed('boss','requestMs',()=>handle(req,res)):handle(req,res);
}
async function handle(req,res){
 res.setHeader('Cache-Control','no-store');const production=process.env.VERCEL_ENV==='production';if((!production&&process.env.VERCEL_ENV!=='preview'&&!serverQa)||process.env.SECTOR_X_COOP_DISABLED==='1')return res.status(503).json({error:'보스 멀티 점검 중입니다.'});
 if(req.method!=='POST')return res.status(405).json({error:'POST only'});
 try{
 const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body??{});if(raw.length>12000)fail('요청이 너무 큽니다.',413);let b;try{b=JSON.parse(raw)}catch{fail('잘못된 요청',400)}
 if(!b||!['config','create','join','status','start','ready','sync','leave'].includes(b.op))fail('잘못된 요청',400);
 if(b.op==='config')return res.status(200).json({production,operatorOnly:production,maxPlayers:4});
 const url=process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL,token=process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN;if(!url||!token)fail('테스트 저장소 연결 필요',503);
 const redis=async cmd=>{const q=await fetch(url.replace(/\/$/,''),{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(cmd),signal:AbortSignal.timeout(3000)});const d=await q.json();if(!q.ok||d.error)fail('테스트 저장소 오류',503);return d.result;};
 const now=Date.now(),auth=()=>xHostAuthorized(b,redis,production);
 if(b.op==='create'){
  if(!(await auth()))fail(production?'운영자 코드 인증 브라우저에서만 방을 만들 수 있습니다.':'방장 해금 인증이 필요합니다.',403);
  for(let i=0;i<5;i++){const code=randomBytes(4).toString('hex').toUpperCase(),{room,player}=createXRoom(code,now,b.nickname),key=xRoomKey(code,production),value=serializeXRoom(room);
   if(production){if(Number(await redis(['EVAL',productionCreateScript,1,key,value,now,ttl]))!==1)fail('운영자 방이 이미 열려 있습니다. 기존 방 재접속 또는 종료 후 생성하세요.',409);return res.status(200).json({token:player.token,snapshot:xSnapshot(room,player)});}
   if(await redis(['SET',key,value,'NX','EX',ttl]))return res.status(200).json({token:player.token,snapshot:xSnapshot(room,player)});
  }fail('방 생성 실패',503);
 }
 if(typeof b.room!=='string'||!/^[A-F0-9]{8}$/.test(b.room))fail('방 코드 오류',400);
 if(b.op!=='join'&&(typeof b.token!=='string'||!/^[a-f0-9]{48}$/.test(b.token)))fail('방 인증 오류',401);
 const authorized=b.op==='start'?await auth():false,key=xRoomKey(b.room,production);
 if(b.op==='sync'){if(!Array.isArray(b.frames)||b.frames.length>48||!Number.isSafeInteger(b.seq)||b.seq<1)fail('잘못된 입력 프레임',400);return res.status(200).json(await engine.sync(key,{redis,key},b));}
 for(let i=0;i<5;i++){const raw=await redis(['GET',key]);if(!raw)fail('방 없음',404);const room=JSON.parse(raw),result=checkedXOperation(room,b,Date.now(),authorized,operateXRoom);if(Number(await redis(['EVAL',cas,1,key,raw,serializeXRoom(room),ttl]))===1)return res.status(200).json(result);}
 fail('방 동기화 경합 · 다시 시도하세요.',423);
 }catch(e){if(serverQa)serverQa.add('boss','errors',1);return res.status(e.status||503).json({error:e.status?e.message:'보스 테스트 서버 오류'});}
}
