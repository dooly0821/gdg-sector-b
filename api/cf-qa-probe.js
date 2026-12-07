// Preview-only external websocket probe. No production rooms or Redis.
const base="https://gdg-multiplayer.blue37002.workers.dev";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const stats=a=>{if(!a.length)return null;const s=[...a].sort((a,b)=>a-b);return {median:Math.round((s[Math.floor((s.length-1)/2)]+s[Math.ceil((s.length-1)/2)])/2),p95:Math.round(s[Math.ceil(s.length*.95)-1]),max:Math.round(s.at(-1))};};
function socket(secret){
 return new Promise((resolve,reject)=>{
  const ws=new WebSocket(base.replace("https:","wss:")+"/test/probe-v1",["gdg-qa-v1",secret]);
  const pending=new Map();let id=0,closed=false;
  const timer=setTimeout(()=>{ws.close();reject(Error("open timeout"));},4000);
  const api={ws,closed:()=>closed,request(body){return new Promise((resolve,reject)=>{if(ws.readyState!==1)return reject(Error("socket closed"));const key=++id,start=performance.now(),timeout=setTimeout(()=>{pending.delete(key);reject(Error("reply timeout"));},2500);pending.set(key,{resolve,reject,timeout,start});try{ws.send(JSON.stringify({id:key,body}));}catch(e){clearTimeout(timeout);pending.delete(key);reject(e);}});}};
  ws.addEventListener("open",()=>{clearTimeout(timer);resolve(api);},{once:true});
  ws.addEventListener("error",()=>{clearTimeout(timer);reject(Error("websocket error"));});
  ws.addEventListener("close",()=>{closed=true;clearTimeout(timer);reject(Error("websocket closed"));for(const p of pending.values()){clearTimeout(p.timeout);p.reject(Error("socket closed"));}pending.clear();});
  ws.addEventListener("message",e=>{try{const r=JSON.parse(e.data),p=pending.get(r.id);if(!p)return;pending.delete(r.id);clearTimeout(p.timeout);p.resolve({...r,ms:performance.now()-p.start});}catch{}});
 });
}
async function group(n,secret){
 const clients=[],tokens=[],rtts=[],gaps=[],last=Array(n).fill(null),errors={},leave=[];let room=null,attempted=0,success=0,unexpectedClose=false,issue=null;
 const call=async(i,op,extra={})=>{const r=await clients[i].request({op,room,token:tokens[i],layoutRevision:4,...extra});if(r.status!==200){errors[r.status]=(errors[r.status]??0)+1;throw Error("HTTP "+r.status+" "+op);}return r;};
 try{
  for(let i=0;i<n;i++)clients.push(await socket(secret));
  const first=await call(0,"create",{nickname:"PROBE0"});room=first.data.snapshot.room;tokens.push(first.data.token);
  for(let i=1;i<n;i++){const r=await call(i,"join",{nickname:"PROBE"+i});tokens.push(r.data.token);}
  await call(0,"start");for(let i=0;i<n;i++)await call(i,"ready");
  const begin=performance.now();
  await Promise.all(clients.map(async(_,i)=>{for(let tick=0;tick<28;tick++){
   const delay=begin+tick*350-performance.now();if(delay>0)await sleep(delay);
   attempted++;try{const r=await call(i,"sync",{inputSeq:tick+1,input:{keys:i===0&&tick%8<4?["KeyW"]:[],yaw:0,pitch:0}});const now=performance.now();rtts.push(r.ms);if(last[i]!==null)gaps.push(now-last[i]);last[i]=now;success++;if(r.data.snapshot.players.length!==n)throw Error("member count");}catch(e){issue=String(e.message);break;}
  }}));
 }catch(e){issue=String(e.message);}finally{
  unexpectedClose=clients.some(c=>c.closed());
  for(let i=tokens.length-1;i>=0;i--){try{leave.push((await call(i,"leave")).data.left===true);}catch{leave.push(false);}}
  for(const c of clients)try{c.ws.close(1000,"QA complete");}catch{}
 }
 return {players:n,syncAttempted:attempted,syncSuccess:success,errors,rtt:stats(rtts),updateGap:stats(gaps),unexpectedClose,leave,issue};
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="GET"||process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="cloudflare-multiplayer"||!process.env.GDG_CF_QA_PROBE_V1)return res.status(404).json({error:"disabled"});
 const secret=process.env.GDG_CF_QA_PROBE_V1;
 try{
  const h=await fetch(base+"/health",{signal:AbortSignal.timeout(4000)}),health=await h.json();
  if(!h.ok||health.qaProtocol!==2)return res.status(503).json({error:"QA deployment not ready",healthStatus:h.status});
  const groups=[];for(const n of [2,4])groups.push(await group(n,secret));
  return res.status(200).json({healthStatus:h.status,qaProtocol:health.qaProtocol,groups});
 }catch(e){return res.status(503).json({error:"probe unavailable"});}
}
