// Keep diagnostics categorical: never forward provider URLs, keys, or response text.
export class RedisRestError extends Error{
 constructor(message,storageIssue){super(message);this.status=503;this.storageIssue=storageIssue;}
}
const reader=new Set(['GET','MGET','PING']);
const temporary=new Set([408,500,502,503,504]);
const classify=code=>code===429?'rate-limited':code===401||code===403?'authorization':temporary.has(code)?'upstream-unavailable':'upstream-rejected';
function reason(raw,fallback){
 const msg=typeof raw==='string'?raw.slice(0,240).toLowerCase():'';
 if(/max (daily |monthly )?requests? limit exceeded/.test(msg))return 'request-quota';
 if(/db capacity quota exceeded|max data size exceeded|out of memory|^oom\b/.test(msg))return 'storage-capacity';
 if(/max (request|single record|record|key) size exceeded/.test(msg))return 'request-size';
 if(/bandwidth.*(quota|limit) exceeded/.test(msg))return 'bandwidth-quota';
 if(/wrongpass|noauth|noperm|read.only|invalid or missing auth token/.test(msg))return 'authorization';
 if(/rate limit|too many requests|commands.per.second/.test(msg))return 'rate-limited';
 return fallback;
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// A provider quota rejection is not transient CAS contention. Suppress bursts
// per database in this warm instance; never fabricate a successful response.
const quotaCooldown=new Map();
// Hard quotas cannot recover on a two-second retry loop. Keep rate-limit backoff unchanged.
const cooldownMs={'request-quota':30000,'bandwidth-quota':30000,'rate-limited':1000};
const sharedReads=new Map();
function rejected(endpoint,issue,clock,message){
 const delay=cooldownMs[issue];
 if(delay){quotaCooldown.delete(endpoint);quotaCooldown.set(endpoint,{issue,until:clock()+delay});while(quotaCooldown.size>64)quotaCooldown.delete(quotaCooldown.keys().next().value);}
 return new RedisRestError(message,issue);
}
// Coalesce only identical concurrent PING/MGET calls; never cache a response or
// merge gameplay GET/CAS/writes. A completed request is removed immediately.
export async function redisREST(config,command,options){
 const {url,token}=config;
 if(command[0]!=='PING'&&command[0]!=='MGET')return performRedisREST(config,command,options);
 const key=JSON.stringify([url.replace(/\/$/,''),token,command,options.timeout]);
 let pending=sharedReads.get(key);
 if(!pending){
  if(sharedReads.size>=64)return performRedisREST(config,command,options);
  pending=performRedisREST(config,command,options).finally(()=>sharedReads.delete(key));
  sharedReads.set(key,pending);
 }
 const result=await pending;return Array.isArray(result)?result.slice():result;
}
async function performRedisREST({url,token},command,{timeout,fetcher=fetch,sleep=wait,clock=Date.now}){
 const endpoint=url.replace(/\/$/,'');
 const cooldown=quotaCooldown.get(endpoint);
 if(cooldown&&clock()<cooldown.until)throw new RedisRestError('협동 저장 서버 요청 한도 복구 대기 중입니다.',cooldown.issue);
 if(cooldown)quotaCooldown.delete(endpoint);
 const signal=AbortSignal.timeout(timeout),safe=reader.has(command[0]);
 const options={method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(command),signal};
 for(let attempt=0;attempt<2;attempt++){
  let res;
  try{res=await fetcher(endpoint,options);}
  catch{throw new RedisRestError('협동 저장 서버에 연결하지 못했습니다.',signal.aborted?'timeout':'connection');}
  if(!res.ok){
   const code=res.status;let issue=classify(code);
   try{issue=reason((await res.json())?.error,issue);}catch{}
   if(safe&&!attempt&&!signal.aborted&&issue==='upstream-unavailable'&&temporary.has(code)&&!res.headers.get('retry-after')){
    await sleep(55+Math.floor(Math.random()*65));
    if(!signal.aborted)continue;
   }
   throw rejected(endpoint,issue,clock,'협동 저장 서버 연결에 실패했습니다.');
  }
  let data;try{data=await res.json();}catch{throw new RedisRestError('협동 저장 서버 응답이 올바르지 않습니다.','invalid-response');}
  if(!data||data.error||!Object.hasOwn(data,'result'))throw rejected(endpoint,reason(data?.error,'command-rejected'),clock,'협동 저장 서버 처리 오류입니다.');
  return data.result;
 }
}
export function storageIssueField(error){return error instanceof RedisRestError?{storageIssue:error.storageIssue}:{};}
