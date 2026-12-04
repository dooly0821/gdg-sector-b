import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {createXRoom,operateXRoom} from '../server/sector-x-room.js';

const port=8098,origin='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,PORT:String(port),UPSTASH_REDIS_REST_URL:'',UPSTASH_REDIS_REST_TOKEN:'',KV_REST_API_URL:'',KV_REST_API_TOKEN:''},stdio:'ignore'});
let browser;
try{
 for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(r=>setTimeout(r,80));}
 browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const coop of [false,true]){
  const page=await browser.newPage({viewport:{width:560,height:410}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  let hostState;
  if(!coop)await page.route('**/api/profile',route=>route.fulfill({json:{hellUnlocked:true}}));
  if(coop){
   const start=Date.now(),{room,player:host}=createXRoom('LOCALQA1',start,'HostQA',7);
   for(let i=1;i<4;i++)operateXRoom(room,{op:'join',nickname:'PeerQA'+i},start);
   hostState=host;
   const ps=Object.values(room.players);
   operateXRoom(room,{op:'start',token:host.token},start,true);
   for(const p of ps)operateXRoom(room,{op:'ready',token:p.token},start);
   await page.addInitScript(s=>sessionStorage.setItem('gdg.x.coop.session',JSON.stringify(s)),{room:room.code,token:host.token,handoff:true});
   await page.route('**/api/sector-x-room',async route=>{
    const body=route.request().postDataJSON(),now=Date.now();
    for(const p of ps.slice(1)){p.lastSeen=now;p.lastInput=now;}
    try{await route.fulfill({json:body.op==='config'?{production:false,maxPlayers:4}:operateXRoom(room,body,now)});}
    catch(e){await route.fulfill({status:e.status??500,json:{error:e.message}});}
   });
  }
  await page.goto(origin+(coop?'/sector-x-coop.html':'/sector-x.html'));
  await page.locator('#introEnter').waitFor({state:'visible',timeout:120000});
  await page.locator('#introEnter').click();
  await page.waitForFunction(()=>document.pointerLockElement?.tagName==='CANVAS',null,{timeout:25000});
  for(const [action,ready,status] of [['pick up','E · 화물 집기','운반 중'],['drop','E · 화물 내려놓기','빈손'],['pick up again','E · 화물 집기','운반 중']]){
   let updated=false;
   for(let attempt=0;attempt<3&&!updated;attempt++){
    if(!attempt||!hostState||hostState.useResult.startsWith('입력 지연')||(hostState.carry===null)===(status==='운반 중')){
     // Wait for an actionable prompt. On a slow software-rendered browser,
     // the game may intentionally discard a stale edge and ask for a re-press.
     await page.waitForFunction(({ready,coop})=>document.querySelector('#prompt').textContent===ready&&
       (!coop||document.body.classList.contains('playingX')),{ready,coop},{timeout:25000});
     if(hostState&&(hostState.carry!==null)===(status==='운반 중')){updated=true;break;}
     await page.keyboard.press('KeyE',{delay:90});
    }
    updated=await page.waitForFunction(status=>document.querySelector('#cargoStatus').textContent.includes(status),status,{timeout:7000})
     .then(()=>true,error=>{if(error.name!=='TimeoutError')throw error;return false;});
   }
   assert(updated,(coop?'Co-op':'Solo')+' '+action+' did not update cargo: '+await page.locator('#prompt').textContent());
   if(hostState){
    assert.equal(hostState.carry,status==='운반 중'?1:null);
    assert.equal(hostState.useResult,action==='drop'?'화물 내려놓기 완료':'화물 집기 완료');
   }
  }
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS WebGL '+(coop?'four player room':'single player')+' with E pickup, drop and re-pick via the real game page');
  await page.close();
 }
}finally{await browser?.close();server.kill();}
