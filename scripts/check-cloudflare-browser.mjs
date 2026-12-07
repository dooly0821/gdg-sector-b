import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {WebSocketServer} from 'ws';
import {QaRooms,reply} from '../cloudflare/qa-room.js';
const level=process.env.QA_LEVEL??'normal',count=Number(process.env.QA_PLAYERS||1),base='http://127.0.0.1:8099';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,PORT:'8099',UPSTASH_REDIS_REST_URL:'',UPSTASH_REDIS_REST_TOKEN:'',KV_REST_API_URL:'',KV_REST_API_TOKEN:''},stdio:'inherit'});
let browser,releaseLastReady=()=>{};const pages=[],errors=[],statuses={},latencies=[];
const lastReadyGate=new Promise(resolve=>{releaseLastReady=resolve;});
let withheldReady=false,hostReadyReply=false,hostReadyRetries=0,heldOrigin=null;
const qa=new QaRooms(),socketServer=new WebSocketServer({host:'127.0.0.1',port:8100});
await new Promise((resolve,reject)=>{socketServer.once('listening',resolve);socketServer.once('error',reject);});
let wireCount=0;
socketServer.on('connection',(ws,req)=>{
 const i=Number(new URL(req.url,'http://localhost').searchParams.get('client'));
 let active=false,seq=0;
 ws.on('message',async raw=>{
  let frame;try{frame=JSON.parse(raw.toString());}catch{return;}
  const body=frame.body,start=performance.now();
  const send=r=>{statuses[r.status]=(statuses[r.status]??0)+1;wireCount++;if(ws.readyState===1)ws.send(JSON.stringify(r));};
  if(count>1&&body.op==='ready'){
   if(i===0&&hostReadyRetries++===0){send({id:frame.id,status:423,data:{error:'QA one retryable ready response'}});return;}
   if(i===count-1){withheldReady=true;await lastReadyGate;}
  }
  if(body.op==='sync'&&active){seq++;if(seq===6){send({id:frame.id,status:423,data:{error:'QA contention'}});return;}if(seq===10)await sleep(650);else await sleep([25,50,85,125][seq%4]);}
  const r=reply(qa,raw.toString());
  if(body.op==='ready'&&i===0&&r.status===200)hostReadyReply=true;
  if(body.op==='sync'&&r.status===200){active=r.data.snapshot?.phase==='playing';if(active)latencies.push(performance.now()-start);}
  send(r);
 });
});

try{
 for(let i=0;i<80;i++){try{if((await fetch(base)).ok)break;}catch{}await sleep(100);}
 browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
 for(let i=0;i<count;i++){
  const context=await browser.newContext({viewport:{width:640,height:480}});
  const page=await context.newPage();pages.push(page);page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(level=>localStorage.setItem('gdg.settings',JSON.stringify({quality:'PERFORMANCE',scale:.55,audio:false,difficulty:level})),level);
  await page.route('**/app.js*',async route=>{const res=await route.fetch();await route.fulfill({response:res,body:('import {RoomSocketTransport} from "./room-socket.js";\nconst qaSocket=new RoomSocketTransport('+JSON.stringify('ws://127.0.0.1:8100/?client='+i)+');\n'+(await res.text()).replace("new CoopClient().request('list')","new CoopClient(null,null,null,qaSocket).request('list')").replace("},coopMessage,coopInput);","},coopMessage,coopInput,qaSocket);")).replace('const perfRender=performance.now()-perfRenderStart;', 'const perfRender=performance.now()-perfRenderStart;window.__frames?.push([rawDt*1000,perfPhysics,perfRender,s.adaptiveScale??1,renderer.worldDrawStats?.instances??0,performance.memory?.usedJSHeapSize??0]);')+'\n;window.__frames=[];window.qa={state:()=>({layout:session?.layoutRevision??3,worldUpper:worlds?.[0]?.blocks?.some(b=>b[6]==="upper-deck"&&b[9]?.parent&&b[9]?.decks?.length>1),mode,phase:coop?.snapshot?.phase,players:coop?.snapshot?.players?.length,x:session?.x,y:session?.y,z:session?.z,yaw:session?.yaw,pitch:session?.pitch,failed:session?.failed,flashlight:session?.flashlight,steps:session?.steps,hard:session?.netHardCorrections??0,frame:session?.frameDiagnostics,grounded:session?.grounded,slide:session?.slideTime,carried:session?.carried,recovery:!!session?.netRecoveryNeeded,pending:coop?.motionFrames?.length,connection:coop?.connectionState,gl:!!renderer?.gl,gap:coop?.snapshotGap,rtt:coop?.rtt}),measure:()=>({frames:window.__frames.splice(0),heap:performance.memory?.usedJSHeapSize??null,glError:renderer?.gl?.getError(),lost:renderer?.gl?.isContextLost(),difficulty:session?.difficultyLevel,ghosts:session?.haunt?.length??0}),controls:(i)=>{if(mode!=="game"||session?.failed)return;keys.clear();keys.add("KeyW");keys.add("ShiftLeft");session.yaw=Math.atan2(Math.sin(session.yaw+.65),Math.cos(session.yaw+.65));if(i%4===0)jump=true;if(i%7===0)session.slideRequested=true;coop?.inputChanged();},leave:()=>coop?.leave()};'});});
  await page.route('**/api/room',async route=>{errors.push('Unexpected HTTP room request in WebSocket test');await route.abort();});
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
  await pages[0].locator('[data-action="coop-difficulty-'+level+'"]').click();await sleep(600);await pages[0].locator('[data-action="coop-start"]').click();
  for(let t=0;t<750&&!(hostReadyReply&&withheldReady);t++)await sleep(200);
  assert(hostReadyReply&&withheldReady&&hostReadyRetries>=2,'fixture must retry host ready and delay the last player');
  await pages[0].waitForFunction(()=>qa.state().phase==='loading'&&(qa.state().mode==='game'||document.querySelector('#load-detail').textContent.includes('팀원 준비 대기')),null,{timeout:12000});
  const waiting=await pages[0].evaluate(()=>({mode:qa.state().mode,loading:!document.querySelector('#loading').hidden,locked:document.pointerLockElement===document.querySelector('#world')}));
  assert.deepEqual(waiting,{mode:'loading',loading:true,locked:false},'must not show live controls before all players are ready');
  const host=pages[0];await host.bringToFront();
  heldOrigin=await host.evaluate(()=>{const {x,z}=qa.state();return {x,z};});
  // Playwright's single keydown deliberately sends no OS repeat. The player
  // holds W during readiness, while another teammate starts moving afterward.
  await host.keyboard.down('KeyW');
  releaseLastReady();
 }
 await Promise.all(pages.map(p=>p.waitForFunction(()=>window.qa.state().mode==='game'&&(!window.qa.state().phase||window.qa.state().phase==='playing')&&!!window.qa.state().frame,{},{timeout:150000})));
 const before=await Promise.all(pages.map(p=>p.evaluate(()=>qa.state())));
 console.log('BROWSER_LAYOUT '+JSON.stringify(before.map(x=>({layout:x.layout,worldUpper:x.worldUpper,gl:x.gl}))));
 assert(before.every(x=>x.layout===4&&x.worldUpper&&x.gl),'layout revision 4, connected geometry and WebGL required');
 if(count>1){
  const host=pages[0];
  try{
   // The separate packet-level test checks all healthy peers at every party
   // size. In the two-client browser case also observe a second renderer
   // moving; avoid requiring a background 4th software-rendered tab's FPS.
   if(count===2){
    const peer=pages[1],peerStart=await peer.evaluate(()=>{const {x,z}=qa.state();return {x,z};});
    await peer.evaluate(()=>qa.controls(1));
    await peer.waitForFunction(o=>{const {x,z}=qa.state();return Math.hypot(x-o.x,z-o.z)>.10;},peerStart,{timeout:24000});
   }
   await host.waitForFunction(o=>{const {x,z}=qa.state();return Math.hypot(x-o.x,z-o.z)>.10;},heldOrigin,{timeout:25000});
  }finally{await host.keyboard.up('KeyW');}
  console.log('PASS team readiness and WASD held before start without key repeat for '+count+' players');
 }
 await Promise.all(pages.map(p=>p.evaluate(()=>qa.measure())));
 const started=performance.now(),frames=pages.map(()=>[]),heaps=pages.map(()=>[]),glErrors=[],lost=[],observations=[];
 let iteration=0;
 while(performance.now()-started<(process.env.QA_READY_ONLY==='1'?4500:45000)){
  await Promise.all(pages.map(p=>p.evaluate(i=>qa.controls(i),iteration++)));
  await sleep(700);
  const result=await Promise.all(pages.map(p=>p.evaluate(()=>({m:qa.measure(),s:qa.state()}))));
  for(const [i,{m,s}] of result.entries()){frames[i].push(...m.frames);heaps[i].push(m.heap);if(m.glError)glErrors.push(m.glError);if(m.lost)lost.push(i);observations.push({i,mode:s.mode,phase:s.phase,failed:s.failed,ghosts:m.ghosts,difficulty:m.difficulty});}
  if(result.every(x=>x.s.mode!=='game'))break;
 }
 const pct=(a,p)=>{a=[...a].sort((a,b)=>a-b);return a[Math.max(0,Math.ceil(p*a.length)-1)]??null;};
 const out=frames.map((f,i)=>{const d=f.map(x=>x[0]).filter(x=>x>0),last=d.slice(-Math.max(1,Math.floor(d.length/3))),first=d.slice(0,Math.max(1,Math.floor(d.length/3)));return {frames:d.length,fps:d.length*1000/d.reduce((a,b)=>a+b,0),p50:pct(d,.5),p95:pct(d,.95),p99:pct(d,.99),max:Math.max(0,...d),over100:d.filter(x=>x>=100).length,physicsP95:pct(f.map(x=>x[1]),.95),renderCpuP95:pct(f.map(x=>x[2]),.95),scaleMin:Math.min(1,...f.map(x=>x[3])),instancesP95:pct(f.map(x=>x[4]),.95),firstP95:pct(first,.95),lastP95:pct(last,.95),heapStart:heaps[i][0],heapEnd:heaps[i].at(-1),heapMax:Math.max(0,...heaps[i]),ghostsMax:Math.max(0,...observations.filter(x=>x.i===i).map(x=>x.ghosts)),final:observations.filter(x=>x.i===i).at(-1)};});
 assert(wireCount>0,'WebSocket messages required');console.log('CF_BROWSER_SOCKET '+JSON.stringify({wireCount,count,level,statuses}));
 console.log('FRAME_BROWSER '+JSON.stringify({level,count,wallSeconds:(performance.now()-started)/1000,clients:out,errors,glErrors,lost,statuses}));
 assert(out.every(x=>x.frames>0&&x.final?.difficulty===level),'frame and difficulty evidence required');assert.equal(errors.length,0);assert.equal(glErrors.length,0);assert.equal(lost.length,0);
}finally{
 releaseLastReady();
 const leaves=await Promise.allSettled(pages.map(p=>p.evaluate(()=>qa.leave())));
 // Drain pending intercepted network requests before destroying browser contexts.
 const drains=await Promise.allSettled(pages.map(p=>p.unrouteAll({behavior:'wait'})));
 console.log('PLAY_CLEANUP '+JSON.stringify({count,leaves:leaves.map(x=>x.status==='fulfilled'?x.value??null:false),drains:drains.map(x=>x.status)}));
 try{await browser?.close();}finally{for(const ws of socketServer.clients)ws.terminate();await new Promise(resolve=>socketServer.close(resolve));server.kill();}
 if(count>1)assert(leaves.every(x=>x.status==='fulfilled'&&x.value===true),'all isolated clients must leave');
 assert(drains.every(x=>x.status==='fulfilled'),'intercepted requests must drain');
}
