// Progress requests are only made in the lobby/results, never in a playing room.
function deviceKey(){
 let key=localStorage.getItem('gdg.profile.v1');
 if(!/^[a-f0-9]{64}$/.test(key??'')){key=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');localStorage.setItem('gdg.profile.v1',key);}
 return key;
}
export async function progressRequest(op,extra={}){
 const res=await fetch('/api/profile',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({op,key:deviceKey(),...extra}),signal:AbortSignal.timeout(7500)});
 const body=await res.json();if(!res.ok)throw Error(body.error||'기록 저장 실패');return body;
}
