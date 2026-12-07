// Temporary, explicitly selected normal-multiplayer recovery transport.
// Never falls back between stores mid-session; old Redis data stays intact.
const endpoint="https://gdg-multiplayer.blue37002.workers.dev/internal/emergency/";
export function recoveryConfigured(env=process.env){
 return ["production","preview"].includes(env.VERCEL_ENV)&&/^[a-f0-9]{64}$/.test(env.GDG_EMERGENCY_CF_TOKEN??"");
}
export async function recoveryRequest(method,body,env=process.env,fetcher=fetch){
 if(!recoveryConfigured(env))throw Object.assign(Error("복구 서버 연결 설정 오류"),{status:503});
 const r=await fetcher(endpoint+env.VERCEL_ENV+"/room",{method,headers:{"Authorization":"Bearer "+env.GDG_EMERGENCY_CF_TOKEN,"Content-Type":"application/json"},...(method==="POST"?{body:JSON.stringify(body)}:{}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(method==="GET"?4000:5000)});
 let value;try{value=await r.json();}catch{throw Object.assign(Error("복구 서버 응답 오류"),{status:503});}
 if(r.status===401&&body?.token==null&&body?.op!=="join")throw Object.assign(Error("복구 서버 인증 오류"),{status:503});
 return {status:r.status,value};
}
