import {createHash,timingSafeEqual} from 'node:crypto';
import {runtimeRoomStorageKey} from './room-service.js';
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
const claimScript="local owner=redis.call('GET',KEYS[2]); if owner and owner~=ARGV[1] then return {0} end; if not owner then redis.call('SET',KEYS[2],ARGV[1]) end; local old=redis.call('GET',KEYS[1]); if old then return {1,old} end; redis.call('SET',KEYS[1],ARGV[2]); return {1,ARGV[2]}";
export async function profileRequest(body,{redis,prefix,now=Date.now(),roomKey=runtimeRoomStorageKey}){
 if(!body||!validKey(body.key))throw error('기기 인증이 필요합니다.',400);
 const id=hash(body.key),key=prefix+'profile:'+id;
 if(body.op==='status'){const raw=await redis(['GET',key]);return raw?JSON.parse(raw):{hellUnlocked:false};}
 if(body.op!=='claim'||typeof body.room!=='string'||!/^([A-Z0-9]{6})$/.test(body.room)||typeof body.token!=='string'||!/^[a-f0-9]{48}$/.test(body.token))throw error('잘못된 클리어 인증입니다.',400);
 const raw=await redis(['GET',roomKey(body.room)]);
 const proof=verifyHellClear(raw?JSON.parse(raw):null,body.token);
 const record={hellUnlocked:true,unlockedAt:now,nickname:proof.nickname,quota:proof.quota};
 const result=await redis(['EVAL',claimScript,2,key,prefix+'receipt:'+proof.receipt,id,JSON.stringify(record)]);
 if(!Array.isArray(result)||Number(result[0])!==1)throw error('이미 다른 기기 프로필에 저장된 기록입니다.',409);
 return JSON.parse(result[1]);
}
