// Protected Vercel preview only; bounded, isolated and no production writes.
const base="https://gdg-multiplayer.blue37002.workers.dev";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function socket(secret,host){
 return new Promise((resolve,reject)=>{
  const ws=new WebSocket(base.replace("https:","wss:")+"/test/persist-probe-v2",["gdg-persist-v2",secret,host?"qa-host":"qa-peer"]);
  let id=0;const pending=new Map(),timer=setTimeout(()=>{ws.close();reject(Error("open timeout"));},4000);
  ws.addEventListener("open",()=>{clearTimeout(timer);resolve({close:()=>ws.close(),ask:(channel,body)=>new Promise((resolve,reject)=>{const key=++id,t=setTimeout(()=>{pending.delete(key);reject(Error("reply timeout"));},3000);pending.set(key,{resolve,reject,t});try{ws.send(JSON.stringify({id:key,channel,body}));}catch(e){clearTimeout(t);pending.delete(key);reject(e);}})});},{once:true});
  ws.addEventListener("error",()=>{clearTimeout(timer);reject(Error("socket error"));});
  ws.addEventListener("close",()=>{clearTimeout(timer);reject(Error("socket closed"));for(const p of pending.values()){clearTimeout(p.t);p.reject(Error("socket closed"));}pending.clear();});
  ws.addEventListener("message",e=>{try{const r=JSON.parse(e.data),p=pending.get(r.id);if(p){clearTimeout(p.t);pending.delete(r.id);p.resolve(r);}}catch{}});
 });
}
async function group(n,secret){
 const sockets=[],out={players:n,normal:null,boss:null,issue:null};
 try{
  for(let i=0;i<n;i++)sockets.push(await socket(secret,i===0));
  for(const channel of ["normal","boss"]){
   const boss=channel==="boss",tokens=[],result={requests:0,accepted:0,authDenials:0,loadedSnapshots:0,leaves:0,uniquePlayers:false};
   out[channel]=result;
   let room;
   const call=async(i,op,extra={},status=200)=>{result.requests++;const r=await sockets[i].ask(channel,{op,room,token:tokens[i],layoutRevision:4,...extra});if(r.status!==status)throw Error(channel+" "+op+" expected "+status+" got "+r.status);if(status===200)result.accepted++;else result.authDenials++;return r.data;};
   if(boss)await call(1,"create",{nickname:"PEER",operator:true},403);
   const a=await call(0,"create",{nickname:"HOST"});room=a.snapshot.room;tokens.push(a.token);
   for(let i=1;i<n;i++)tokens.push((await call(i,"join",{nickname:"QA"+i})).token);
   result.uniquePlayers=new Set(tokens).size===n;if(!result.uniquePlayers)throw Error("duplicate membership");
   if(boss)await call(1,"start",{},403);
   await call(0,"start");for(let i=0;i<n;i++)await call(i,"ready");
   for(let tick=1;tick<=6;tick++){
    await sleep(60);
    for(let i=0;i<n;i++){
     const extra=boss?{seq:tick,frames:[]}:{inputSeq:tick,input:{keys:i===0?["KeyW"]:[],yaw:0,pitch:0}};
     const data=await call(i,"sync",extra);if(data.snapshot.phase!=="playing"||data.snapshot.players.length!==n)throw Error("state not preserved");if(data.snapshot.players.some(p=>p.token))throw Error("token leak");result.loadedSnapshots++;
    }
   }
   await call(0,boss?"status":"sync",{token:"0".repeat(48)},401);
   for(let i=n-1;i>=0;i--){if((await call(i,"leave")).left===true)result.leaves++;}
  }
 }catch(e){out.issue=e.message;}finally{for(const s of sockets)try{s.close();}catch{}}
 return out;
}
// Read-only source inventory, capped to one SCAN page, no values or keys in response.
async function source(){
 const url=process.env.KV_REST_API_URL,token=process.env.KV_REST_API_READ_ONLY_TOKEN;
 if(!url||!token)return {configured:false};
 try{
  const r=await fetch(url,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(["SCAN","0","MATCH","gdg:progress:v1:*","COUNT",100]),signal:AbortSignal.timeout(4000)});
  const v=await r.json(),result=v.result;
  if(!r.ok||!Array.isArray(result)||!Array.isArray(result[1]))return {configured:true,readable:false,http:r.status,quota:/limit|quota|max requests/i.test(String(v.error??""))};
  const counts={profiles:0,codes:0,operatorBrowsers:0,other:0};
  for(const k of result[1]){const s=String(k);if(s.startsWith("gdg:progress:v1:profile:"))counts.profiles++;else if(s.startsWith("gdg:progress:v1:code:"))counts.codes++;else if(s.startsWith("gdg:progress:v1:operator-browser:"))counts.operatorBrowsers++;else counts.other++;}
  return {configured:true,readable:true,http:r.status,firstPageOnly:true,complete:String(result[0])==="0",counts};
 }catch{return {configured:true,readable:false,issue:"request failed"};}
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="GET"||process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="cloudflare-multiplayer"||!process.env.GDG_CF_QA_PROBE_V1)return res.status(404).json({error:"disabled"});
 const h=await fetch(base+"/test/durable-health",{signal:AbortSignal.timeout(4000)}).catch(()=>null);if(!h?.ok)return res.status(503).json({error:"durable candidate not ready",health:h?.status??null});
 const health=await h.json();if(health.qaProtocol!==3)return res.status(503).json({error:"wrong version"});
 const groups=[];for(const n of [2,3,4])groups.push(await group(n,process.env.GDG_CF_QA_PROBE_V1));
 return res.status(200).json({health,groups,source:await source()});
}
