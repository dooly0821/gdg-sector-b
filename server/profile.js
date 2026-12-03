import {createHash,timingSafeEqual,randomBytes} from 'node:crypto';
import {runtimeRoomStorageKey} from './room-service.js';
import {ownerDigest as operatorDigest,operatorBrowserKey,operatorBrowserAuthorized} from './sector-x-access.js';
const error=(message,status)=>Object.assign(new Error(message),{status});
const hash=s=>createHash('sha256').update(s).digest('hex');
const validKey=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const eq=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export function verifyHellClear(room,token){
 if(!room||room.phase!=='complete'||room.shared?.difficultyLevel!=='hell')throw error('서버에서 확인된 헬 클리어 기록이 없습니다.',409);
 const q=room.shared,n=q.startCount,quota=[0,30,40,50,70][n];
 if(!Number.isInteger(n)||n<2||n>4||!Array.isArray(q.states)||q.states.length!==quota||!q.states.every(v=>v==='DELIVERED'))throw error('완료 기록 검증 실패',409);
 const p=Object.values(room.players??{}).find(p=>eq(p.token,token));
 if(!p||!p.id||!room.chatEpoch)throw error('현재 방의 참가 인증이 만료되었습니다.',401);
 return {receipt:hash(room.code+'|'+room.chatEpoch+'|'+p.id),nickname:p.name,quota};
}
// All reward and lobby authorization writes are separate from the simulation.
export const normalizeAccessCode=value=>{
 if(typeof value!=='string'||value.length>64)return null;
 const s=value.trim().toUpperCase().replace(/[-\s]/g,'');
 return /^X[A-F0-9]{32}$/.test(s)?'X-'+s.slice(1).match(/.{8}/g).join('-'):null;
};
const codeScript="local old=redis.call('GET',KEYS[1]); if old then return {1,old} end; if redis.call('EXISTS',KEYS[2])==1 then return {0} end; redis.call('SET',KEYS[2],ARGV[2]); redis.call('SET',KEYS[1],ARGV[1]); return {1,ARGV[1]}";
// Operator beta invitation: only a SHA-256 digest is checked in production.
// Each browser must independently prove the operator code; legacy owner remains valid.
const operatorScript="local old=redis.call('GET',KEYS[2]); if not old then redis.call('SET',KEYS[2],ARGV[1]) else local p=cjson.decode(old); if p.hellUnlocked~=true then redis.call('SET',KEYS[2],ARGV[1]) end end; redis.call('SET',KEYS[1],'1'); return 1";
const roomCodeOk=s=>typeof s==='string'&&/^[A-Z0-9]{6}$/.test(s);
const tokenOk=s=>typeof s==='string'&&/^[a-f0-9]{48}$/.test(s);
export function lobbyProof(room,token,hostOnly=false){
 if(!room||room.phase!=='lobby'||!room.chatEpoch||!room.host)throw error('협동 대기실에서만 인증할 수 있습니다.',409);
 const p=Object.values(room.players??{}).find(p=>eq(p.token,token));
 if(!p)throw error('방 연결이 만료되었습니다.',401);
 if(hostOnly&&p.id!==room.host)throw error('방장만 보스 모드를 인증할 수 있습니다.',403);
 return {host:room.host,epoch:room.chatEpoch,room:room.code};
}
export async function profileRequest(body,{redis,prefix,now=Date.now(),roomKey=runtimeRoomStorageKey,generate=()=>randomBytes(16).toString('hex'),operatorCodeDigest=operatorDigest}){
 if(!body||!validKey(body.key))throw error('기기 인증이 필요합니다.',400);
 const id=hash(body.key),key=prefix+'profile:'+id;
 const profile=async()=>{const raw=await redis(['GET',key]);return raw?JSON.parse(raw):{hellUnlocked:false};};
 const getRoom=async()=>{if(!roomCodeOk(body.room)||!tokenOk(body.token))throw error('잘못된 방 인증입니다.',400);const raw=await redis(['GET',roomKey(body.room)]);return raw?JSON.parse(raw):null;};
 if(body.op==='status')return profile();
 if(body.op==='operatorStatus'){
  if(prefix!=='gdg:progress:v1:')return {operatorAuthorized:false};
  return {operatorAuthorized:await operatorBrowserAuthorized(redis,prefix,operatorCodeDigest,id)&&(await profile()).hellUnlocked===true};
 }
 if(body.op==='claim'){
  const proof=verifyHellClear(await getRoom(),body.token);
  for(let attempt=0;attempt<3;attempt++){
   const code=normalizeAccessCode('X'+generate());if(!code)throw error('코드 생성 실패',503);
   const result=await redis(['EVAL',codeScript,2,prefix+'receipt:'+proof.receipt,prefix+'code:'+hash(code),code,JSON.stringify({quota:proof.quota,issuedAt:now})]);
   if(Array.isArray(result)&&Number(result[0])===1)return {code:result[1],quota:proof.quota};
  }
  throw error('코드 발급을 다시 시도하세요.',503);
 }
 if(body.op==='redeem'){
  const code=normalizeAccessCode(body.code);if(!code)throw error('접근 코드 형식을 확인하세요.',400);
  const digest=hash(code);
  if(prefix==='gdg:progress:v1:'&&eq(digest,operatorCodeDigest)){
   const record={hellUnlocked:true,unlockedAt:now,source:'operator-invite'};
   const result=await redis(['EVAL',operatorScript,2,operatorBrowserKey(prefix,digest,id),key,JSON.stringify(record)]);
   if(Number(result)!==1)throw error('운영자 인증 저장에 실패했습니다. 다시 시도하세요.',503);
   return profile();
  }
  const raw=await redis(['GET',prefix+'code:'+digest]);if(!raw)throw error('유효하지 않은 접근 코드입니다.',404);
  const previous=await profile();if(previous.hellUnlocked)return previous;
  const record={hellUnlocked:true,unlockedAt:now,quota:JSON.parse(raw).quota};
  await redis(['SET',key,JSON.stringify(record),'NX']);return profile();
 }
 if(body.op==='authorizeRoom'||body.op==='roomStatus'){
  const proof=lobbyProof(await getRoom(),body.token,body.op==='authorizeRoom');
  const grant=prefix+'grant:'+hash(proof.room+'|'+proof.epoch+'|'+proof.host);
  if(body.op==='authorizeRoom'){
   if(!(await profile()).hellUnlocked)throw error('접근 코드를 먼저 인증하세요.',403);
   await redis(['SET',grant,'1','EX',7200]);
  }
  return {hostAuthorized:(await redis(['GET',grant]))==='1',host:proof.host};
 }
 throw error('잘못된 요청입니다.',400);
}
