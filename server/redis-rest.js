// Keep diagnostics categorical: never forward provider URLs, keys, or response text.
export class RedisRestError extends Error{
 constructor(message,storageIssue){super(message);this.status=503;this.storageIssue=storageIssue;}
}
const reader=new Set(['GET','MGET','PING']);
const temporary=new Set([408,500,502,503,504]);
const classify=code=>code===429?'rate-limited':code===401||code===403?'authorization':temporary.has(code)?'upstream-unavailable':'upstream-rejected';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
export async function redisREST({url,token},command,{timeout,fetcher=fetch,sleep=wait}){
 const signal=AbortSignal.timeout(timeout),safe=reader.has(command[0]);
 const options={method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(command),signal};
 for(let attempt=0;attempt<2;attempt++){
  let res;
  try{res=await fetcher(url.replace(/\/$/,''),options);}
  catch{throw new RedisRestError('협동 저장 서버에 연결하지 못했습니다.',signal.aborted?'timeout':'connection');}
  if(!res.ok){
   const code=res.status;
   if(safe&&!attempt&&!signal.aborted&&temporary.has(code)&&!res.headers.get('retry-after')){
    await res.body?.cancel().catch(()=>{});
    await sleep(55+Math.floor(Math.random()*65));
    if(!signal.aborted)continue;
   }
   throw new RedisRestError('협동 저장 서버 연결에 실패했습니다.',classify(code));
  }
  let data;try{data=await res.json();}catch{throw new RedisRestError('협동 저장 서버 응답이 올바르지 않습니다.','invalid-response');}
  if(!data||data.error||!Object.hasOwn(data,'result'))throw new RedisRestError('협동 저장 서버 처리 오류입니다.','command-rejected');
  return data.result;
 }
}
export function storageIssueField(error){return error instanceof RedisRestError?{storageIssue:error.storageIssue}:{};}
