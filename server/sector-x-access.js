// Production beta uses a single room slot; the general Sector B namespace is never accessed.
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
export const ownerDigest='585f0a71a80986078c91231ea038c8f1450ea4f3e202ad60c5b60d5e1d8d1d66';
const previewInviteDigest='af70a23161ae2745fdbaa40d58e0cf00f864add96243de0313958f2a25b2d710';
export const productionRoomKey='gdg:sector-x:beta:v1:room';
export const productionCreateScript="local old=redis.call('GET',KEYS[1]); if old then local r=cjson.decode(old); if r.phase~='closed' and r.phase~='failed' and r.phase~='complete' and tonumber(ARGV[2])-r.lastTick<90000 then return 0 end end; redis.call('SET',KEYS[1],ARGV[1],'EX',ARGV[3]); return 1";
export function xRoomKey(code,production){return production?productionRoomKey:'gdg:preview:sector-x:v1:'+code;}
export const operatorBrowserKey=(prefix,digest,id)=>prefix+'operator-browser:'+digest+':'+id;
export async function operatorBrowserAuthorized(redis,prefix,digest,id){
 if(prefix!=='gdg:progress:v1:')return false;
 if(await redis(['GET',operatorBrowserKey(prefix,digest,id)])==='1')return true;
 return await redis(['GET',prefix+'operator-owner:'+digest])===id;
}
export async function xHostAuthorized(b,redis,production){
 if(!production&&typeof b.invite==='string'&&b.invite.length<=64&&hash(b.invite.trim().toUpperCase())===previewInviteDigest)return true;
 if(typeof b.key!=='string'||!/^[a-f0-9]{64}$/.test(b.key))return false;
 const id=hash(b.key),prefix=production?'gdg:progress:v1:':'gdg:preview:progress:v1:';
 if(production&&!(await operatorBrowserAuthorized(redis,prefix,ownerDigest,id)))return false;
 const raw=await redis(['GET',prefix+'profile:'+id]);return !!raw&&JSON.parse(raw).hellUnlocked===true;
}
export function checkedXOperation(room,body,now,authorized,operate){
 if(room.code!==body.room)throw Object.assign(new Error('방 코드가 일치하지 않습니다.'),{status:404});
 return operate(room,body,now,authorized);
}
