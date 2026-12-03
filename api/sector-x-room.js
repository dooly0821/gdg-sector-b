import {randomBytes,createHash} from 'node:crypto';
import {createSyncEngine} from '../server/room-sync.js';
import {createXRoom,operateXRoom,xSnapshot,serializeXRoom} from '../server/sector-x-room.js';
const fail=(m,status)=>{throw Object.assign(new Error(m),{status});};
const hash=s=>createHash('sha256').update(s).digest('hex');
const ttl=7200;
// Preview-only endpoint. Never touches Sector B rooms or production profiles.
const cas="local v=redis.call('GET',KEYS[1]); if not v or v~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3]);return 1";
const syncCas="local v=redis.call('GET',KEYS[1]); if not v then return {3} end; if v~=ARGV[1] then return {2,v} end; redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3]);return {1}";
const engine=createSyncEngine({read:({redis,key})=>redis(['GET',key]),compare:({redis,key},old,next)=>redis(['EVAL',syncCas,1,key,old,next,ttl]),operate:operateXRoom,serialize:serializeXRoom,error:(message,status)=>Object.assign(new Error(message),{status})});
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');if(process.env.VERCEL_ENV!=='preview')return res.status(404).json({error:'보스 멀티 검수 전용 API'});
 if(req.method!=='POST')return res.status(405).json({error:'POST only'});
 try{
 const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body??{});if(raw.length>12000)fail('요청이 너무 큽니다.',413);let b;try{b=JSON.parse(raw)}catch{fail('잘못된 요청',400)}
 if(!b||!['create','join','status','start','ready','sync','leave'].includes(b.op))fail('잘못된 요청',400);
 const url=process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL,token=process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN;if(!url||!token)fail('테스트 저장소 연결 필요',503);
 const redis=async cmd=>{const q=await fetch(url.replace(/\/$/,''),{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(cmd),signal:AbortSignal.timeout(3000)});const d=await q.json();if(!q.ok||d.error)fail('테스트 저장소 오류',503);return d.result;};
 const prefix='gdg:preview:sector-x:v1:',now=Date.now();
 const auth=async()=>{if(typeof b.invite==='string'&&b.invite.length<=64&&hash(b.invite.trim().toUpperCase())==='af70a23161ae2745fdbaa40d58e0cf00f864add96243de0313958f2a25b2d710')return true;if(typeof b.key!=='string'||!/^[a-f0-9]{64}$/.test(b.key))return false;const raw=await redis(['GET','gdg:preview:progress:v1:profile:'+hash(b.key)]);return !!raw&&JSON.parse(raw).hellUnlocked===true;};
 if(b.op==='create'){if(!(await auth()))fail('방장 해금 인증이 필요합니다.',403);for(let i=0;i<5;i++){const code=randomBytes(4).toString('hex').toUpperCase(),{room,player}=createXRoom(code,now,b.nickname);if(await redis(['SET',prefix+code,serializeXRoom(room),'NX','EX',ttl]))return res.status(200).json({token:player.token,snapshot:xSnapshot(room,player)});}fail('방 생성 실패',503);}
 if(typeof b.room!=='string'||!/^[A-F0-9]{8}$/.test(b.room))fail('방 코드 오류',400);
 if(b.op!=='join'&&(typeof b.token!=='string'||!/^[a-f0-9]{48}$/.test(b.token)))fail('방 인증 오류',401);
 const authorized=b.op==='start'?await auth():false,key=prefix+b.room;
 if(b.op==='sync'){if(!Array.isArray(b.frames)||b.frames.length>48||!Number.isSafeInteger(b.seq)||b.seq<1)fail('잘못된 입력 프레임',400);return res.status(200).json(await engine.sync(key,{redis,key},b));}
 for(let i=0;i<5;i++){const raw=await redis(['GET',key]);if(!raw)fail('방 없음',404);const room=JSON.parse(raw),result=operateXRoom(room,b,Date.now(),authorized);if(Number(await redis(['EVAL',cas,1,key,raw,serializeXRoom(room),ttl]))===1)return res.status(200).json(result);}
 fail('방 동기화 경합 · 다시 시도하세요.',423);
 }catch(e){return res.status(e.status||503).json({error:e.status?e.message:'보스 테스트 서버 오류'});}
}
