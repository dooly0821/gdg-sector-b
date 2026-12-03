// Progress requests are only made in the lobby/results, never in a playing room.
export function deviceKey(){
 try{
 let key=localStorage.getItem('gdg.profile.v1');
 if(!/^[a-f0-9]{64}$/.test(key??'')){key=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');localStorage.setItem('gdg.profile.v1',key);}
 return key;
 }catch{throw Error('브라우저 저장소를 사용할 수 없습니다. 사이트 저장 권한을 확인하세요.');}
}
export async function progressRequest(op,extra={}){
 const res=await fetch('/api/profile',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({op,key:deviceKey(),...extra}),signal:AbortSignal.timeout(7500)});
 let body;try{body=await res.json();}catch{throw Error('인증 서버 응답 오류 (HTTP '+res.status+')');}if(!res.ok)throw Object.assign(new Error(body.error||'기록 저장 실패'),{status:res.status});return body;
}
