import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {packMotion,MOTION_VERSION} from '../dist/motion-input.js';
const base='https://gdg-sector-b.vercel.app',api=base+'/api/room';
const count=Number(process.env.QA_PLAYERS??4),duration=Number(process.env.QA_SECONDS??600)*1000;
const cap=count===4?8500:700,wait=ms=>new Promise(r=>setTimeout(r,ms)),statuses={},latencies=[],peers=[],tokens=new Set(),errors=[],samples=[],events=new Set(),phases=new Set();
let room=null,browser,page,stop=false,requests=0,hostToken=null,started=0,activeMs=0,hostAliveMs=0,prevSample=0,terminal=null,issue=null,botRuns=[],moves=0,attempts=0,maxPending=0,lastHost=null,glLost=false,glErrors=0;
const health=async()=>{const r=await fetch(api,{signal:AbortSignal.timeout(7000)});assert.equal(r.status,200);return r.json();};
const h=await health();assert(h.online&&h.storage==='durable-object'&&h.recoveryMode);assert(h.remainingWrites>cap+35000,'keep at least 35k writes for real players');
console.log('LIVE_BEGIN '+JSON.stringify({count,seconds:duration/1000,remainingWrites:h.remainingWrites,cap}));
async function send(body,source){
 assert(body&&typeof body.op==='string');
 if(body.op==='create'){assert(!room,'only one private room');}
 else if(body.op!=='list'){assert(room&&body.room===room,'never touch public or other rooms');}
 if(body.op==='join'||body.op==='create')assert(/^QA(?:Host|Peer[123])$/.test(body.nickname));
 if(body.op!=='list'&&body.op!=='leave'&&requests>=cap)throw Error('QA write cap');
 requests++;const t=performance.now();
 let r,v;
 try{r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(6000)});v=await r.json();}
 catch{statuses.network=(statuses.network??0)+1;throw Error('network request failed');}
 statuses[r.status]=(statuses[r.status]??0)+1;
 if(body.op==='sync'&&r.ok){latencies.push({ms:performance.now()-t,source});}
 if(r.ok&&v.token){tokens.add(v.token);if(body.op==='create'){room=v.snapshot.room;assert(/^[A-Z2-9]{6}$/.test(room)&&!['GDGS22','GDGS23','GDGS24'].includes(room));hostToken=v.token;}}
 if(v.snapshot){phases.add(v.snapshot.phase);for(const e of v.snapshot.events??[]){if(['cargo','revive','capture','signal','anomaly'].includes(e.type))events.add(e.seq+':'+e.type+':'+(e.result??''));}assert(!v.snapshot.players?.some(p=>p.token),'peer token exposure');}
 return {status:r.status,data:v};
}
async function ok(body,source){const r=await send(body,source);if(r.status!==200)throw Error(body.op+' HTTP '+r.status);return r.data;}
async function bot(i){
 const j=await ok({op:'join',room,nickname:'QAPeer'+i,layoutRevision:4},'peer');
 const p={i,token:j.token,snap:j.snapshot,seq:0,motionSeq:0,epoch:null,frames:[],last:performance.now(),ready:false};peers.push(p);
 while(!stop){
  const t=performance.now(),s=p.snap;
  try{
   if(s.phase==='loading'&&!p.ready){p.snap=(await ok({op:'ready',room,token:p.token},'peer')).snapshot;p.ready=true;}
   else{
    let body={op:'sync',room,token:p.token,inputSeq:++p.seq,input:{keys:[],yaw:s.self?.yaw??0,pitch:0}};
    if(s.phase==='playing'&&!s.self.failed){
     if(p.epoch!==s.motionEpoch){p.epoch=s.motionEpoch;p.motionSeq=s.motionAck??0;p.frames=[];}
     p.frames=p.frames.filter(f=>f[0]>(s.motionAck??0));
     const n=Math.min(32,Math.max(1,Math.floor((t-p.last)*.06))),angle=Math.sin(t/1800+i)*2.8,held=new Set(['KeyW','ShiftLeft',...(p.seq%17===0?['KeyC']:[])]);
     for(let k=0;k<n&&p.frames.length<96;k++)p.frames.push(packMotion(++p.motionSeq,held,angle,0,p.seq%8===0&&k===0,p.seq%13===0&&k===0,s.motionCargoWorldId));
     body={...body,input:{keys:[...held],yaw:angle,pitch:0},motion:{version:MOTION_VERSION,epoch:p.epoch,latest:p.motionSeq,frames:p.frames}};
    }
    p.snap=(await ok(body,'peer')).snapshot;
   }
  }catch(e){if(!stop){errors.push('peer '+i+': '+e.message);if(errors.length>12){stop=true;issue='repeated peer network errors';}}}
  p.last=t;
  await wait(Math.max(20,(p.snap.phase==='playing'?420:850)-(performance.now()-t)));
 }
}
const pct=(a,p)=>{const b=[...a].sort((x,y)=>x-y);return b.length?Math.round(b[Math.ceil(b.length*p)-1]*100)/100:null;};
try{
 browser=await chromium.launch({headless:true,args:['--no-sandbox','--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
 const context=await browser.newContext({viewport:{width:640,height:480}});page=await context.newPage();page.on('pageerror',()=>errors.push('browser JavaScript exception'));
 await page.addInitScript(()=>localStorage.setItem('gdg.settings',JSON.stringify({quality:'PERFORMANCE',scale:.55,audio:false,difficulty:'normal'})));
 // No code redemption, reward issuance or access to real player profiles.
 await page.route('**/api/profile',r=>r.fulfill({status:503,contentType:'application/json',body:'{"error":"QA blocked profile writes"}'}));
 // Load the exact live production app. Only append observation/control hooks.
 await page.route('**/app.js*',async r=>{const res=await r.fetch();const app=await res.text();
 assert(app.includes('function onCoopState')&&app.includes('function coopConnect'),'unexpected deployed client');
 const patched=app.replace('const perfRender=performance.now()-perfRenderStart;', 'const perfRender=performance.now()-perfRenderStart;window.__qaFrames?.push(rawDt*1000);');
 await r.fulfill({response:res,body:patched+`
 ;window.__qaFrames=[];window.liveQA={
 state:()=>({mode,phase:coop?.snapshot?.phase,players:coop?.snapshot?.players?.length,x:session?.x,y:session?.y,z:session?.z,yaw:session?.yaw,pitch:session?.pitch,failed:!!session?.failed,hard:session?.netHardCorrections??0,pending:coop?.motionFrames?.length??0,gap:coop?.snapshotGap,rtt:coop?.rtt,connection:coop?.connectionState,carried:session?.carried,steps:session?.steps,frames:window.__qaFrames.splice(0),gl:!!renderer?.gl,lost:renderer?.gl?.isContextLost(),glError:renderer?.gl?.getError()}),
 drive:(i)=>{if(mode!=="game"||!session||session.failed)return {active:false};const s=session,blocks=nearbyBlocks(worlds[0].blocks,s.x,s.z).concat(lockerDoorBlocks(s)),target=nextTarget(s);keys.clear();let usable=false;if(target?.pos){s.yaw=Math.atan2(s.x-target.pos[0],s.z-target.pos[2]);s.pitch=Math.max(-1.25,Math.min(1.25,Math.atan2(target.pos[1]+.25-s.y-1.58,Math.max(.2,Math.hypot(s.x-target.pos[0],s.z-target.pos[2])))));}else{s.yaw=Math.atan2(Math.sin(s.yaw+.4),Math.cos(s.yaw+.4));}const t=handlingTarget(s,blocks);if(t&&canUse(s,t,blocks)){use();usable=true;}else{keys.add("KeyW");keys.add("ShiftLeft");if(i%9===0)keys.add("KeyC");if(i%4===0)jump=true;if(i%7===0)s.slideRequested=true;if(i%19===0)coop.command("torch");}coop.inputChanged();return {active:true,usable};},
 leave:()=>coop?.leave()
 };`});
 });
 await page.route('**/api/room',async r=>{
  let body;try{body=r.request().postDataJSON();}catch{await r.abort();return;}
  try{
   // The slot is a UI fixture only. Its actual entry is converted to a private create.
   if(body.op==='list'){await r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({recoveryMode:true,bossOnline:false,servers:[{id:'GDGS22',name:'서버 01',count:0,max:4,phase:'empty',joinable:true}]})});return;}
   if(body.op==='enter'){assert(!room);body={op:'create',nickname:'QAHost',layoutRevision:4};}
   const v=await send(body,'browser');await r.fulfill({status:v.status,contentType:'application/json',body:JSON.stringify(v.data)});
  }catch(e){errors.push('browser route: '+e.message);await r.fulfill({status:503,contentType:'application/json',body:'{"error":"QA route failed"}'});}
 });
 await page.goto(base,{waitUntil:'domcontentloaded',timeout:45000});await page.waitForFunction(()=>!!window.liveQA);
 await page.locator('[data-pane="coop"]').first().click();await page.locator('#coop-nickname').fill('QAHost');await page.locator('#server-join').click();
 await page.waitForFunction(()=>window.liveQA.state().players===1,null,{timeout:20000});
 for(let i=1;i<count;i++){botRuns.push(bot(i));for(let k=0;k<100&&peers.length<i;k++)await wait(100);assert.equal(peers.length,i,'peer joined');}
 await page.waitForFunction(n=>window.liveQA.state().players===n,count,{timeout:20000});
 await page.locator('[data-action="coop-difficulty-normal"]').click();await wait(500);await page.locator('[data-action="coop-start"]').click();
 await page.waitForFunction(()=>{const s=liveQA.state();return s.mode==='game'&&s.phase==='playing'&&s.gl;},null,{timeout:150000});
 started=performance.now();prevSample=started;let i=0;
 while(!stop&&performance.now()-started<duration){
  const d=await page.evaluate(i=>({drive:liveQA.drive(i),s:liveQA.state()}),i++);
  const s=d.s,t=performance.now(),delta=t-prevSample;prevSample=t;
  if(s.phase==='playing')activeMs+=delta;if(s.phase==='playing'&&!s.failed)hostAliveMs+=delta;
  if(d.drive.usable)attempts++;
  if(lastHost&&[s.x,s.z,lastHost.x,lastHost.z].every(Number.isFinite))moves+=Math.hypot(s.x-lastHost.x,s.z-lastHost.z);lastHost=s;
  samples.push({gap:s.gap,rtt:s.rtt,pending:s.pending,hard:s.hard,frames:s.frames,connection:s.connection,failed:s.failed,phase:s.phase});
  maxPending=Math.max(maxPending,s.pending);glLost||=!!s.lost;if(s.glError)glErrors++;
  if(['failed','complete','closed'].includes(s.phase)){terminal=s.phase;break;}
  if(i%15===0)console.log('LIVE_PROGRESS '+JSON.stringify({elapsed:Math.round((t-started)/1000),requests,phase:s.phase,pending:s.pending,connection:s.connection,alive:!s.failed}));
  await wait(700);
 }
}catch(e){issue=e.message;}finally{
 stop=true;await Promise.allSettled(botRuns);
 try{if(page&&hostToken)await page.evaluate(()=>liveQA.leave());}catch{}
 for(const token of tokens){try{await send({op:'leave',room,token},'cleanup');}catch{}}
 try{await browser?.close();}catch{}
}
const frames=samples.flatMap(x=>x.frames).filter(x=>Number.isFinite(x)&&x>0);
const end=await health().catch(()=>null);
const result={count,targetSeconds:duration/1000,wallSeconds:started?(performance.now()-started)/1000:0,activeSeconds:activeMs/1000,hostAliveSeconds:hostAliveMs/1000,requests,statuses,hostRtt:{p50:pct(latencies.filter(x=>x.source==='browser').map(x=>x.ms),.5),p95:pct(latencies.filter(x=>x.source==='browser').map(x=>x.ms),.95)},peerRtt:{p50:pct(latencies.filter(x=>x.source==='peer').map(x=>x.ms),.5),p95:pct(latencies.filter(x=>x.source==='peer').map(x=>x.ms),.95)},maxPending,hardCorrections:Math.max(0,...samples.map(x=>x.hard)),snapshotGapP95:pct(samples.map(x=>x.gap).filter(Number.isFinite),.95),renderedFrames:frames.length,softwareFrameP95:pct(frames,.95),glLost,glErrors,errors:errors.slice(0,20),moveMeters:Math.round(moves*10)/10,useAttempts:attempts,events:[...events].reduce((a,e)=>{const k=e.split(':').slice(1).join(':');a[k]=(a[k]??0)+1;return a;},{}),phases:[...phases],terminal,issue,remainingWrites:end?.remainingWrites,online:end?.online};
console.log('LIVE_RESULT '+JSON.stringify(result));
assert(!issue,'test did not complete: '+issue);assert(activeMs>=duration*.95,'room ended early; continuous play not verified');assert(hostAliveMs>0&&moves>.1&&frames.length>0,'browser movement not established');assert(!glLost&&glErrors===0,'WebGL error');assert(!errors.length,'client errors');assert(end?.online,'production health failed');assert(!Object.entries(statuses).some(([k,v])=>v>0&&(+k>=500||k==='network'||+k===429)),'server errors');
