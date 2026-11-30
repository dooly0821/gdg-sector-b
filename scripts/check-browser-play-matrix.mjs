import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
const count=Number(process.env.QA_PLAYERS||1),base='http://127.0.0.1:8099';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,PORT:'8099',UPSTASH_REDIS_REST_URL:'',UPSTASH_REDIS_REST_TOKEN:'',KV_REST_API_URL:'',KV_REST_API_TOKEN:''},stdio:'inherit'});
let browser;const pages=[],errors=[],statuses={},latencies=[];
try{
 for(let i=0;i<80;i++){try{if((await fetch(base)).ok)break;}catch{}await sleep(100);}
 browser=await chromium.launch({headless:true,args:['--no-sandbox','--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
 for(let i=0;i<count;i++){
  const context=await browser.newContext({viewport:{width:800,height:600}});
  const page=await context.newPage();pages.push(page);page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('gdg.settings',JSON.stringify({quality:'PERFORMANCE',scale:.5,audio:false,difficulty:'normal'})));
  await page.route('**/app.js*',async route=>{const res=await route.fetch();await route.fulfill({response:res,body:(await res.text())+'\n;window.qa={state:()=>({layout:session?.layoutRevision??2,worldUpper:worlds?.[0]?.blocks?.some(b=>b[6]==="upper-deck"&&b[9]?.parent),mode,phase:coop?.snapshot?.phase,players:coop?.snapshot?.players?.length,x:session?.x,y:session?.y,z:session?.z,yaw:session?.yaw,pitch:session?.pitch,failed:session?.failed,flashlight:session?.flashlight,steps:session?.steps,hard:session?.netHardCorrections??0,frame:session?.frameDiagnostics,grounded:session?.grounded,slide:session?.slideTime,carried:session?.carried,recovery:!!session?.netRecoveryNeeded,pending:coop?.motionFrames?.length,connection:coop?.connectionState,gl:!!renderer?.gl,gap:coop?.snapshotGap,rtt:coop?.rtt}),leave:()=>coop?.leave()};'});});
  // Inject one retryable collision per client after play begins and realistic bounded jitter.
  let active=false,seq=0;
  await page.route('**/api/room',async route=>{
   const req=route.request(),body=req.postDataJSON();const start=performance.now();
   if(body.op==='sync'&&active){seq++;if(seq===6){statuses[423]=(statuses[423]??0)+1;await route.fulfill({status:423,contentType:'application/json',body:JSON.stringify({error:'QA contention'})});return;}if(seq===10)await sleep(650);else await sleep([25,50,85,125][seq%4]);}
   const res=await route.fetch();const status=res.status();statuses[status]=(statuses[status]??0)+1;
   if(body.op==='sync'&&status===200){const data=await res.json();active=data.snapshot?.phase==='playing';if(active)latencies.push(performance.now()-start);}
   await route.fulfill({response:res});
  });
  await page.goto(base);await page.waitForFunction(()=>!!window.qa);
 }
 if(count===1){await pages[0].click('#start');await pages[0].locator('[data-action="solo-confirm"]').click();}
 else{
  // Local public-slot UI only; isolated process and no production credentials.
  for(const [i,page] of pages.entries()){
   await page.locator('[data-pane="coop"]').first().click();await page.locator('#coop-nickname').fill('QAWorker'+i);
   await page.locator('#server-join').click();await page.waitForFunction(()=>window.qa.state().players>=1);
  }
  await pages[0].waitForFunction(n=>window.qa.state().players===n,count);
  await pages[0].locator('[data-action="coop-start"]').click();
 }
 await Promise.all(pages.map(p=>p.waitForFunction(()=>window.qa.state().mode==='game'&&(!window.qa.state().phase||window.qa.state().phase==='playing')&&!!window.qa.state().frame,{},{timeout:150000})));
 const before=await Promise.all(pages.map(p=>p.evaluate(()=>qa.state())));
 const samples=[],turns=[];
 for(const p of pages){await p.bringToFront();const a=await p.evaluate(()=>qa.state());await p.keyboard.press('f');const b=await p.evaluate(()=>qa.state());await p.keyboard.press('f');const c=await p.evaluate(()=>qa.state());assert(Math.abs(Math.cos(b.yaw-a.yaw)+1)<.001,'180 turn');assert(Math.abs(Math.cos(c.yaw-a.yaw)-1)<.001,'return turn');turns.push(true);await p.keyboard.press('q');}
 const sample=async()=>{samples.push(await Promise.all(pages.map(p=>p.evaluate(()=>qa.state()))));};
 await Promise.all(pages.map(p=>p.keyboard.down('w')));await Promise.all(pages.map(p=>p.keyboard.down('ShiftLeft')));
 for(let i=0;i<4;i++){await sleep(300);await sample();}
 await Promise.all(pages.map(p=>p.keyboard.press('Space')));for(let i=0;i<4;i++){await sleep(180);await sample();}
 await Promise.all(pages.map(p=>p.keyboard.press('v')));for(let i=0;i<4;i++){await sleep(220);await sample();}
 await Promise.all(pages.map(p=>p.keyboard.up('w')));await Promise.all(pages.map(p=>p.keyboard.up('ShiftLeft')));
 await Promise.all(pages.map(p=>p.keyboard.press('e')));await sleep(800);await sample();
 console.log('BROWSER_MOTION '+JSON.stringify({count,turns,clients:pages.map((_,i)=>({peakY:Math.max(...samples.map(s=>s[i].y)),maxFrameMs:Math.max(...samples.map(s=>s[i].frame?.frameMs??0)),maxGapMs:Math.max(...samples.map(s=>s[i].gap??0)),maxPending:Math.max(...samples.map(s=>s[i].pending??0)),slideSeen:samples.some(s=>s[i].slide>0),carried:samples.at(-1)[i].carried,recoverySeen:samples.some(s=>s[i].recovery)}))}));
 let after=await Promise.all(pages.map(p=>p.evaluate(()=>qa.state())));console.log('PRE_RECOVERY '+JSON.stringify({count,after,statuses}));const recoveryStart=performance.now();if(count>1&&!after.every(a=>a.phase==='playing'&&a.players===count&&a.connection==='connected')){for(let i=0;i<20;i++){await sleep(500);after=await Promise.all(pages.map(p=>p.evaluate(()=>qa.state())));if(after.every(a=>a.phase==='playing'&&a.players===count&&a.connection==='connected'))break;}}console.log('RECOVERY_RESULT '+JSON.stringify({count,ms:performance.now()-recoveryStart,clients:after.map(a=>({phase:a.phase,connection:a.connection,players:a.players,gap:a.gap}))}));
 for(let i=0;i<count;i++){const a=after[i];assert([a.x,a.y,a.z,a.yaw,a.pitch].every(Number.isFinite));assert.equal(a.layout,2,'latest room revision');assert(a.worldUpper,'actual browser loaded connected third floor');assert(!a.failed,'unexpected capture in initial movement');assert.equal(a.hard,0,'unexpected hard correction');assert(a.steps>=before[i].steps,'movement must not rewind steps');}
 assert.equal(errors.length,0,errors.join('; '));assert(!Object.keys(statuses).some(s=>+s>=500),'server 5xx');
 if(count>1)assert(after.every(a=>a.phase==='playing'&&a.players===count&&a.connection==='connected'));
 console.log('PLAY_MATRIX '+JSON.stringify({count,before,after,statuses,requests:latencies.length,medianMs:latencies.sort((a,b)=>a-b)[Math.floor(latencies.length/2)]??null,errors}));
}finally{
 const leaves=await Promise.allSettled(pages.map(p=>p.evaluate(()=>qa.leave())));
 // Drain pending intercepted network requests before destroying browser contexts.
 const drains=await Promise.allSettled(pages.map(p=>p.unrouteAll({behavior:'wait'})));
 console.log('PLAY_CLEANUP '+JSON.stringify({count,leaves:leaves.map(x=>x.status==='fulfilled'?x.value??null:false),drains:drains.map(x=>x.status)}));
 try{await browser?.close();}finally{server.kill();}
 if(count>1)assert(leaves.every(x=>x.status==='fulfilled'&&x.value===true),'all isolated clients must leave');
 assert(drains.every(x=>x.status==='fulfilled'),'intercepted requests must drain');
}
