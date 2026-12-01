// Limited, private-room smoke test. No public rooms, no credentials required.
import {performance} from 'node:perf_hooks';
const URL='https://gdg-sector-b.vercel.app/api/room';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pctl=(arr,p)=>arr.length?Math.round([...arr].sort((a,b)=>a-b)[Math.max(0,Math.ceil(arr.length*p)-1)]):null;
const clients=[];let requests=0;const LIMIT=1100;
async function call(body){
 if(requests>=LIMIT)throw Error('request budget exhausted');const start=performance.now();requests++;
 try{const r=await fetch(URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({layoutRevision:3,...body}),signal:AbortSignal.timeout(4500)});
 let json;try{json=await r.json()}catch{json={error:'non-JSON response'};}
 return {status:r.status,json,ms:performance.now()-start};
 }catch(e){return {status:0,json:{error:e.name},ms:performance.now()-start};}
}
async function retry(body){let result;for(let i=0;i<5;i++){result=await call(body);if(result.status===200)return result.json;if(result.status!==423)break;await wait(100+i*70);}throw Error(body.op+' HTTP '+result.status+' '+String(result.json.error??'').slice(0,100));}
async function stage(n){
 const own=[];let room,cleanupOk=0,cleanupFailed=0;
 try{
  const first=await retry({op:'create',nickname:'GDGTEST01'});room=first.snapshot.room;own.push({token:first.token,seq:0,snap:first.snapshot});clients.push(...own);
  for(let i=1;i<n;i++){const j=await retry({op:'join',room,nickname:'GDGTEST0'+(i+1)});const c={token:j.token,seq:0,snap:j.snapshot};own.push(c);clients.push(c);}
  await retry({op:'start',room,token:own[0].token,level:'hell'});
  for(const c of own){const r=await retry({op:'ready',room,token:c.token});c.snap=r.snapshot;}
  if(own.at(-1).snap.layoutRevision!==3)throw Error('new warehouse layout not active');
  if(own.at(-1).snap.difficulty?.level!=='hell')throw Error('Hell mode not selected');
  if(own.at(-1).snap.phase!=='playing')throw Error('not playing');
  const start=performance.now(),duration=75000,stats=[],gaps=[],drifts=[];let frames=0,valid=0,ended=false;const perClient=own.map(()=>({rtts:[],gaps:[],processing:[],failures:0,downed:false,ghostsMax:0}));let checkpoint=15000;
  const settled=await Promise.allSettled(own.map(async(c,i)=>{
   let rtt=120,cont=0,last=start,priorElapsed=0,tick=0;const metric=perClient[i];
   await wait(i*43);
   while(performance.now()-start<duration&&!ended&&requests<LIMIT-5*n-(n===2?12:0)){
    const elapsed=performance.now()-start,phase=Math.floor(elapsed/1600)%4;
    const keys=phase===0?['KeyW','ShiftLeft']:phase===1?['KeyW','ShiftLeft','KeyC','Space']:phase===2?['KeyD','KeyC','Space']:['KeyS'];
    const commands=tick%12===0?[{seq:++c.seq,type:'torch'}]:[];
    const r=await call({op:'sync',room,token:c.token,input:{keys,yaw:i*Math.PI/2+phase*.25,pitch:0},commands});stats.push({status:r.status,ms:r.ms});if(r.status!==200)metric.failures++;
    if(r.status===200){const s=r.json.snapshot;if(!s||s.layoutRevision!==3||!s.self||s.players.length!==n||!['x','y','z','vx','vz'].every(k=>Number.isFinite(s.self[k])))throw Error('invalid snapshot');
     const now=performance.now();gaps.push(now-last);metric.gaps.push(now-last);metric.rtts.push(r.ms);metric.downed||=!!s.self.failed;metric.ghostsMax=Math.max(metric.ghostsMax,s.haunt?.length??0);if(Number.isFinite(s.serverSent)&&Number.isFinite(s.serverReceived))metric.processing.push(Math.max(0,s.serverSent-s.serverReceived));last=now;valid++;if(s.elapsed<priorElapsed)throw Error('server clock reversed');priorElapsed=s.elapsed;c.snap=s;
     if(s.phase!=='playing')ended=true;
     rtt=rtt*.8+r.ms*.2;cont=Math.max(0,cont-1);tick++;
    }else if(r.status===423){cont=Math.min(5,cont+1);}else if([401,404,503].includes(r.status)||r.status===0){ended=true;}
    frames++;
    if(performance.now()-start>=checkpoint){console.log('GDG_PROGRESS '+JSON.stringify({seconds:+((performance.now()-start)/1000).toFixed(2),requests:stats.length,successful:valid,downed:perClient.map(p=>p.downed),phase:own.map(p=>p.snap.phase)}));checkpoint+=15000;}
    const normal=Math.max(55,Math.min(155,35+rtt*.25+Math.max(0,n-2)*15));
    await wait((r.status===423?Math.min(220,45+20*cont)+32:Math.max(100,normal+14)));
   }
  }));
  const rejected=settled.filter(r=>r.status==='rejected');if(rejected.length)throw rejected[0].reason;
  const ok=stats.filter(r=>r.status===200),statusCounts={};for(const r of stats)statusCounts[r.status]=(statusCounts[r.status]??0)+1;
  const wall=(performance.now()-start)/1000;
  const report={players:n,seconds:+wall.toFixed(2),requests:stats.length,statusCounts,successful:valid,medianMs:pctl(ok.map(r=>r.ms),.5),p95Ms:pctl(ok.map(r=>r.ms),.95),p99Ms:pctl(ok.map(r=>r.ms),.99),maxMs:pctl(ok.map(r=>r.ms),1),p95SnapshotGapMs:pctl(gaps,.95),maxSnapshotGapMs:pctl(gaps,1),gameSeconds:+Math.max(...own.map(c=>c.snap.elapsed??0)).toFixed(2),lastPhases:own.map(c=>c.snap.phase),ended,budgetLimited:wall<74.9&&!ended,perClient:perClient.map(p=>({requests:p.rtts.length+p.failures,success:p.rtts.length,failures:p.failures,medianMs:pctl(p.rtts,.5),p95Ms:pctl(p.rtts,.95),p99Ms:pctl(p.rtts,.99),maxMs:pctl(p.rtts,1),maxGapMs:pctl(p.gaps,1),serverP95Ms:pctl(p.processing,.95),serverMaxMs:pctl(p.processing,1),downed:p.downed,ghostsMax:p.ghostsMax})),over500:ok.filter(r=>r.ms>500).length,over1000:ok.filter(r=>r.ms>1000).length,moved:own.map(c=>+(c.snap.self.steps??0).toFixed(2))};
  console.log('GDG_RESULT '+JSON.stringify(report));
  return report;
 }finally{if(room)for(const c of own.reverse()){try{await retry({op:'leave',room,token:c.token});cleanupOk++}catch(e){cleanupFailed++;console.log('cleanup: '+e.message)}}console.log('GDG_CLEANUP '+JSON.stringify({players:n,cleanupOk,cleanupFailed,requests}));}
}
let health,data;
for(let i=0;i<4;i++){
 const start=performance.now();requests++;health=await fetch(URL,{signal:AbortSignal.timeout(6000)});data=await health.json();console.log('GDG_HEALTH '+JSON.stringify({http:health.status,ms:Math.round(performance.now()-start),online:data.online,storage:data.storage,region:data.region,maxPlayers:data.maxPlayers,netRevision:data.netRevision??1}));
 if(health.ok&&data.online&&data.netRevision===6)break;
 await wait(1500);
}
if(!health?.ok||!data?.online||data.netRevision!==6)throw Error('production revision 6 not visible');
requests++;const home=await fetch('https://gdg-sector-b.vercel.app/',{signal:AbortSignal.timeout(6000),cache:'no-store'});const html=await home.text();const patch=home.ok&&html.includes('app.js?v=20261201-latency-tail');console.log('GDG_PATCH '+JSON.stringify({http:home.status,patch}));if(!patch)throw Error('latest production client not visible');
requests++;const plan=await fetch('https://gdg-sector-b.vercel.app/upper-plan.js',{signal:AbortSignal.timeout(6000),cache:'no-store'});const verified=plan.ok&&(await plan.text()).includes('UPPER_PLAN_NORMAL');console.log('GDG_COLD_PATCH '+JSON.stringify({http:plan.status,verified}));if(!verified)throw Error('optimized map plan not deployed');
requests++;const profile=await fetch('https://gdg-sector-b.vercel.app/difficulty.js',{signal:AbortSignal.timeout(6000),cache:'no-store'});const softened=profile.ok&&(await profile.text()).includes('speed:1.10,range:1.16,hearing:1.18,interval:.78');console.log('GDG_HELL_PATCH '+JSON.stringify({http:profile.status,verified:softened}));if(!softened)throw Error('Hell tuning not deployed');
requests++;const light=await fetch('https://gdg-sector-b.vercel.app/shift-events.js',{signal:AbortSignal.timeout(6000),cache:'no-store'});const bright=light.ok&&(await light.text()).includes("level==='easy'?2.10:1.75");console.log('GDG_LIGHT_PATCH '+JSON.stringify({http:light.status,verified:bright}));if(!bright)throw Error('lighting not deployed');
requests++;const linked=await fetch('https://gdg-sector-b.vercel.app/connected-upper.js',{signal:AbortSignal.timeout(6000),cache:'no-store'});const connected=linked.ok&&(await linked.text()).includes('CONNECTED_PATHS');console.log('GDG_CONNECTED_PATCH '+JSON.stringify({http:linked.status,verified:connected}));if(!connected)throw Error('connected routes not deployed');
const reports=[];for(const n of [3]){reports.push(await stage(n));await wait(400);}
console.log('GDG_SUMMARY '+JSON.stringify({reports,requests}));
if(reports.some(r=>r.seconds<60||r.ended||r.budgetLimited))throw Error('continuous play did not reach target duration');
