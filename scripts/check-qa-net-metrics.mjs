// Local-only load reproduction, timed clients over HTTP, controlled Redis REST emulator.
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {fork} from 'node:child_process';
import {createHash} from 'node:crypto';
import {encodeXMotion} from '../dist/sector-x-motion.js';
import {xRoomKey} from '../server/sector-x-access.js';
import {createQaMetrics} from '../dist/qa-net-metrics.js';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const seconds=Number(process.env.QA_SECONDS||45);
assert(Number.isInteger(seconds)&&seconds>=5&&seconds<=1200);
const cases=[['standard',2,'normal'],['standard',3,'hell'],['standard',4,'hell'],['boss',4,'boss']];
const scenario=process.env.QA_SCENARIO??'all',stage=process.env.QA_BOSS_STAGE??'early';
const webgl=process.env.QA_WEBGL==='1';
if(webgl)assert(scenario==='4-boss'&&stage==='awakened','WebGL fixture targets awakened Boss only');
assert(['all','2-normal','3-hell','4-hell','4-boss'].includes(scenario),'unsupported QA_SCENARIO');
assert(['early','awakened'].includes(stage),'unsupported QA_BOSS_STAGE');
const selected=cases.filter(([scope,n,level])=>scenario==='all'||scenario===n+'-'+level);
const store=new Map();
const key='1'.repeat(64); // synthetic local preview profile, never logged or sent remotely
store.set('gdg:preview:progress:v1:profile:'+createHash('sha256').update(key).digest('hex'),JSON.stringify({hellUnlocked:true}));
let redisRequests=0;
const redis=http.createServer(async(req,res)=>{
 try{
  let raw='';for await(const c of req)raw+=c;const [cmd,...a]=JSON.parse(raw);
  const n=++redisRequests;await sleep([8,12,16,23,34,60][n%6]);
  let v;
  if(cmd==='PING')v='PONG';
  else if(cmd==='GET')v=store.get(a[0])??null;
  else if(cmd==='MGET')v=a.map(k=>store.get(k)??null);
  else if(cmd==='SET'){if(a.includes('NX')&&store.has(a[0]))v=null;else{store.set(a[0],a[1]);v='OK';}}
  else if(cmd==='EVAL'){
   const [code,count,...args]=a;
   if(code.includes('return {3}')){
    const id=args[count-1],old=store.get(id),expect=args[count];
    if(!old)v=[3];else if(count===2&&store.has(args[0]))v=[0,old];
    // Deterministic injected conflicts; include authoritative value, like real CAS.
    else if(n%19===0||expect!==old)v=[2,old];
    else{store.set(id,args[count+1]);v=[1];}
   }else if(count===2&&code.includes("'NX'")){
    const [lock,id,token]=args;if(store.has(lock))v=[0];else{store.set(lock,token);v=[1,store.get(id)??''];}
   }else if(count===2){
    const [lock,id,token,value]=args;v=Number(store.get(lock)===token);if(v){store.set(id,value);store.delete(lock);}
   }else if(code.includes("'DEL'")){
    const [lock,token]=args;v=Number(store.get(lock)===token);if(v)store.delete(lock);
   }else{
    const [id,expect,value]=args;v=Number(store.get(id)===expect);if(v)store.set(id,value);
   }
  }else throw Error('unexpected synthetic Redis operation');
  res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({result:v}));
 }catch{res.writeHead(500,{'Content-Type':'application/json'}).end('{"error":"fixture error"}');}
});
async function ephemeral(){const s=http.createServer();s.listen(0,'127.0.0.1');await once(s,'listening');const p=s.address().port;await new Promise(r=>s.close(r));return p;}
redis.listen(0,'127.0.0.1');await once(redis,'listening');
const redisUrl='http://127.0.0.1:'+redis.address().port;
const port=await ephemeral(),base='http://127.0.0.1:'+port;
const env={...process.env,PORT:String(port),GDG_QA_METRICS:'1',UPSTASH_REDIS_REST_URL:redisUrl,UPSTASH_REDIS_REST_TOKEN:'synthetic-qa',KV_REST_API_URL:'',KV_REST_API_TOKEN:''};
delete env.VERCEL;delete env.VERCEL_ENV;delete env.SECTOR_X_COOP_DISABLED;
const child=fork(new URL('../server/index.mjs',import.meta.url),[],{env,stdio:['ignore','ignore','inherit','ipc']});
const started=performance.now();let browser,page,heartbeat,browserInput;const browserErrors={page:0,request:0};
async function request(scope,body){
 const res=await fetch(base+(scope==='boss'?'/api/sector-x-room':'/api/room'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(2500)});
 return {status:res.status,data:await res.json()};
}
async function required(scope,body){const r=await request(scope,body);assert.equal(r.status,200,scope+' '+body.op);return r.data;}
async function reset(){const ack=once(child,'message');child.send('gdg-qa-reset');assert.equal((await ack)[0],'gdg-qa-reset');}
try{
 let ok=false;for(let i=0;i<60;i++){try{ok=(await fetch(base+'/__gdg_qa_metrics',{signal:AbortSignal.timeout(500)})).ok;}catch{}if(ok)break;await sleep(50);}assert(ok);
 console.log(JSON.stringify({type:'setup',serverReadyMs:Math.round(performance.now()-started),redis:'loopback REST emulator with 8–60 ms artificial delays and deterministic conflicts'}));
 for(const [scope,count,level] of selected){
  const awakened=scope==='boss'&&stage==='awakened';
  const cold=performance.now(),host=await required(scope,{op:'create',nickname:'QA Worker',layoutRevision:4,key}),room=host.snapshot.room;
  const peers=[host];for(let i=1;i<count-(webgl?1:0);i++)peers.push(await required(scope,{op:'join',room,nickname:'QA Worker '+i,layoutRevision:4}));
  if(webgl){
   const {chromium}=await import('playwright');
   browser=await chromium.launch({headless:true,args:['--no-sandbox','--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
   page=await browser.newPage({viewport:{width:640,height:480}});
   page.on('pageerror',()=>browserErrors.page++);
   page.on('requestfailed',e=>{if(e.url().startsWith(base))browserErrors.request++;});
   await page.goto(base+'/sector-x-coop.html?gdgQa=1');
   await page.locator('#xNickname').fill('QA WebGL');
   await page.locator('#xRoomCode').fill(room);
   await page.locator('#xJoin').click();
   await page.waitForFunction(()=>document.querySelector('#xLobbyNotice').textContent.includes('4 / 4'),null,{timeout:20000});
  }
  await required(scope,{op:'start',room,token:host.token,key,...(scope==='standard'?{level}:{})});
  let warmPhase;for(const p of peers)warmPhase=(await required(scope,{op:'ready',room,token:p.token})).snapshot.phase;
  if(webgl){
   assert.equal(warmPhase,'loading');
   heartbeat=setInterval(()=>{void Promise.allSettled(peers.map(p=>request(scope,{op:'status',room,token:p.token})));},5000);
   await page.locator('#introEnter').waitFor({state:'visible',timeout:150000});
   clearInterval(heartbeat);
   await page.locator('#introEnter').click();
   await page.waitForFunction(()=>document.body.classList.contains('playingX'),null,{timeout:20000});
   console.log(JSON.stringify({type:'boss_webgl_playing',utc:new Date().toISOString(),players:count,renderedClients:1,simulatedClients:3}));
  }else assert.equal(warmPhase,'playing');
  if(scope==='standard'){const p=peers[0];const first=await required(scope,{op:'sync',room,token:p.token,inputSeq:1,input:{keys:[],yaw:0,pitch:0},commands:[]});assert.equal(first.snapshot.difficulty.level,level);}
  // Mutate only this fixture's private in-memory Redis emulator.
  const id=xRoomKey(room,false);
  function seedDeliveries(delivered){
   const state=JSON.parse(store.get(id));
   assert.equal(state.phase,'playing');
   state.delivered=delivered;store.set(id,JSON.stringify(state));
  }
  if(awakened)seedDeliveries(20);
  const setupMs=Math.round(performance.now()-cold);
  const client=createQaMetrics();let measured=false;const warmStart=performance.now(),samples=Array.from({length:peers.length},()=>({n:1,frame:0,accepted:0,acts:0,last:0,acks:new Map(),status:{}}));
  async function tick(i){const p=peers[i],s=samples[i],n=++s.n;const angle=(Math.floor(n/9)+i/4)*.35,yaw=Math.atan2(Math.sin(angle),Math.cos(angle)),keys=[n%21<13?'KeyW':'KeyD',...(n%5<3?['ShiftLeft']:[]),...(n%31===2?['KeyV']:[])];
   const action=n%26===3;if(action)s.acts++;
   if(action&&measured){if(s.acks.size>=64)s.acks.delete(s.acks.keys().next().value);s.acks.set(s.acts,performance.now());}
   const begin=performance.now();
   const body={op:'sync',room,token:p.token};
   if(scope==='boss'){
    const held=new Set(keys);
    const frames=[];for(let j=0;j<6;j++)frames.push(encodeXMotion(++s.frame,held,yaw,0,j===0&&n%7===2,j===0&&action?s.acts:0));
    // Resend unacknowledged frames to retain sequence continuity under retries.
    s.pending=(s.pending??[]).concat(frames).slice(0,48);
    s.frame=s.pending.at(-1)?.[0]??s.frame;
    Object.assign(body,{seq:n,frames:s.pending});
   }else Object.assign(body,{inputSeq:n,input:{keys,yaw,pitch:0},commands:action?[{seq:s.acts,type:'torch'}]:[]});
   let r;try{r=await request(scope,body);}catch{r={status:0,data:{}};}
   const now=performance.now();
   if(measured){s.status[r.status]=(s.status[r.status]??0)+1;client.add(scope,'requestMs',now-begin);if(r.status!==200)client.add(scope,'errors',1);}
   if(r.status===200&&r.data.snapshot){const snap=r.data.snapshot;
    if(scope==='boss'){
     s.pending=(s.pending??[]).filter(f=>f[0]>snap.frameAccepted);
     s.accepted=snap.frameAccepted;
     s.frameAck=snap.frameAck;
     s.form=snap.bossPose?.form??0;
     s.bossTime=snap.bossPose?.t??0;
     s.evolved=snap.evolution?.completed===true;
     s.discarded=snap.simDiscardedMs??0;
     s.roomElapsed=snap.elapsed??0;
     if(measured&&snap.phase==='playing'){s.active=(s.active??0)+1;if(s.evolved&&s.form===2)s.awake=(s.awake??0)+1;}
     if(measured&&snap.attack?.stage==='warn')s.warnings=(s.warnings??0)+1;
    }
    if(measured&&s.last)client.add(scope,'snapshotGapMs',now-s.last);
    s.last=measured?now:0;const ack=scope==='boss'?snap.useAck:snap.ack;
    for(const [id,at] of s.acks)if(id<=ack){client.add(scope,'actionAckMs',now-at);s.acks.delete(id);}
   }
  }
  if(awakened){
   const warm=async pred=>{while(!pred()&&performance.now()-warmStart<60000){await Promise.all(peers.map((_,i)=>tick(i)));await sleep(90);}assert(pred(),'fixture did not reach requested boss form');};
   await warm(()=>samples.every(s=>s.form===1&&s.bossTime>=6.0));
   seedDeliveries(55);
   await warm(()=>samples.every(s=>s.evolved&&s.form===2));
   console.log(JSON.stringify({type:'awakened_confirmed_utc',utc:new Date().toISOString(),delivered:55,players:count,bossForm:2}));
  }else while(performance.now()-warmStart<4000){await Promise.all(peers.map((_,i)=>tick(i)));await sleep(90);}
  const warmupMs=Math.round(performance.now()-warmStart);
  await reset();
  if(webgl){
   await page.mouse.click(320,240);
   await page.evaluate(()=>{
    gdgQaMetrics.reset();
    const samples=[];let last=performance.now();
    const probe={running:true,samples,awakened:0,locked:0};window.gdgWebglFixtureFrames=probe;
    function tick(now){
     if(!probe.running)return;
     if(document.visibilityState==='visible'&&document.querySelector('#intro').hidden&&document.querySelector('#bossStatus').textContent.includes('진화체')){
      if(samples.length<10000)samples.push(now-last);
      probe.awakened++;
      if(document.pointerLockElement===document.querySelector('#view'))probe.locked++;
     }
     last=now;requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
   });
   browserInput=setInterval(()=>{void (async()=>{try{await page.keyboard.down('w');await page.keyboard.press('Space');await sleep(180);await page.keyboard.up('w');}catch{browserErrors.page++;}})();},1700);}
  measured=true;
  const steady=performance.now(),acceptedAtStart=samples.map(p=>p.accepted),executedAtStart=samples.map(p=>p.frameAck??0),elapsedAtStart=samples[0].roomElapsed,discardedAtStart=samples[0].discarded;
  console.log(JSON.stringify({type:'steady_begin_utc',utc:new Date().toISOString(),scope,stage:scope==='boss'?stage:null,count,plannedSeconds:seconds}));
  await Promise.all(peers.map(async(_,i)=>{await sleep(i*11);while(performance.now()-steady<1000*seconds){const at=performance.now();await tick(i);await sleep(Math.max(8,105-(performance.now()-at)));}}));
  if(webgl){
   clearInterval(browserInput);await page.keyboard.up('w');
   const browserReport=await page.evaluate(()=>{
    const probe=window.gdgWebglFixtureFrames;probe.running=false;
    const frames=probe.samples.slice().sort((a,b)=>a-b),q=p=>Math.round(frames[Math.min(frames.length-1,Math.ceil(frames.length*p)-1)]??0);
    return {histograms:gdgQaMetrics.snapshot(),renderedFrameIntervals:{count:frames.length,p50Ms:q(.5),p95Ms:q(.95),p99Ms:q(.99),lockedFrames:probe.locked},playing:document.body.classList.contains('playingX'),locked:document.pointerLockElement===document.querySelector('#view'),phase:document.querySelector('#bossStatus').textContent.includes('진화체')?'awakened':'other'};
   });
   console.log(JSON.stringify({type:'boss_webgl_render_sample',browserReport,errors:browserErrors,resolution:'640x480 software WebGL, one rendered browser and three HTTP peers'}));
   assert(browserReport.renderedFrameIntervals.count>0,'no visible awakened scene frame samples');
  }
  const server=await(await fetch(base+'/__gdg_qa_metrics')).json(),snap=client.snapshot();
  assert(server[scope+'.syncCasMs']?.count>0);assert(snap[scope+'.requestMs']?.count>=peers.length*10);
  const inputAccepted=samples.map((p,i)=>p.accepted-acceptedAtStart[i]);
  const inputExecuted=samples.map((p,i)=>(p.frameAck??0)-executedAtStart[i]);
  const activeSnapshots=samples.map(p=>p.active??0),awakenedSnapshots=samples.map(p=>p.awake??0),warningSnapshots=samples.map(p=>p.warnings??0);
  const bossStage={stage,inputAccepted,inputExecuted,activeSnapshots,awakenedSnapshots,warningSnapshots,serverElapsedSeconds:samples[0].roomElapsed-elapsedAtStart,serverDiscardedMs:samples[0].discarded-discardedAtStart};
  console.log(JSON.stringify({type:'wall_clock_http_clients_no_rendering',finishedUtc:new Date().toISOString(),scope,players:count,level,setupMs,warmupMs,steadyMs:Math.round(performance.now()-steady),statusByClient:samples.map(p=>p.status),...(scope==='boss'?{bossStage}:{}),server,client:snap}));
  if(scope==='boss'){
   if(awakened){assert.deepEqual(awakenedSnapshots,activeSnapshots);assert(warningSnapshots.every(n=>n>0),'awakened fixture did not emit warnings');}
   assert(inputAccepted.every(n=>n>=seconds*45),'each boss client must sustain at least 45 accepted input ticks per second over the window');
   assert(inputExecuted.every(n=>n>=seconds*45),'each boss client must sustain at least 45 executed input ticks per second over the window');
  }
  await Promise.allSettled(peers.map(p=>request(scope,{op:'leave',room,token:p.token})));
 }
}finally{clearInterval(heartbeat);clearInterval(browserInput);await browser?.close();child.kill();redis.close();}
