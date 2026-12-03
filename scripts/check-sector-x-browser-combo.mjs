import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {createXRoom,operateXRoom} from '../server/sector-x-room.js';

// Loopback fixture: real room simulation and shipped HTML/JS, four room slots
// and one WebGL client, with three stationary peers. No deployment or live room.
const origin='http://127.0.0.1:8097';
const server=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,PORT:'8097',UPSTASH_REDIS_REST_URL:'',UPSTASH_REDIS_REST_TOKEN:'',KV_REST_API_URL:'',KV_REST_API_TOKEN:''},stdio:'ignore'});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
let browser;
try{
 for(let i=0;i<90;i++){try{if((await fetch(origin)).ok)break;}catch{}await pause(80);}
 const start=Date.now();
 const {room,player:host}=createXRoom('LOCALQA1',start,'HostQA',Number(process.env.QA_COMBO_SEED??7));
 for(let i=1;i<4;i++)operateXRoom(room,{op:'join',nickname:'PeerQA'+i},start);
 operateXRoom(room,{op:'start',token:host.token},start,true);
 const players=Object.values(room.players);
 for(const p of players)operateXRoom(room,{op:'ready',token:p.token},start);
 assert.equal(room.phase,'playing');
 browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:640,height:440}}),errors=[],statuses=[],observed=new Set();
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(s=>sessionStorage.setItem('gdg.x.coop.session',JSON.stringify(s)),{room:room.code,token:host.token,handoff:true});
 await page.route('**/api/sector-x-room',async route=>{
  const body=route.request().postDataJSON();let status=200,value;
  try{
   const now=Date.now();
   for(const p of players.slice(1)){p.lastSeen=now;p.lastInput=now;}
   value=body.op==='config'?{production:false,maxPlayers:4}:operateXRoom(room,body,now);
   if(body.observedAttack)observed.add(body.observedAttack);
  }catch(e){status=e.status??500;value={error:e.message};}
  statuses.push(status);
  await route.fulfill({status,json:value});
 });
 await page.goto(origin+'/sector-x-coop.html');
 await page.locator('#introEnter').waitFor({state:'visible',timeout:175000});
 await page.locator('#introEnter').click();
 await page.locator('#intro').waitFor({state:'hidden',timeout:25000});
 const roleText=await page.locator('#floorWarnings').innerText();
 assert.match(roleText,/1F/);assert.match(roleText,/2F.*층간 이동/);assert.match(roleText,/3F/);
 // Begin the early boss tier only once the real renderer and UI are live.
 const z=Number(process.env.QA_COMBO_Z??87),x=Number(process.env.QA_COMBO_X??-14);
 for(const [i,p] of players.entries())Object.assign(p.state,{x:x+i*.65,z,y:0,grounded:true,vx:0,vy:0,vz:0});
 room.delivered=20;
 Object.assign(room.encounter,{phase:0,seq:2,next:room.encounter.time,attack:null});
 for(const pattern of [process.env.QA_COMBO_FIRST??'엇박 1/2 · 수평 절단',process.env.QA_COMBO_SECOND??'엇박 2/2 · 고정 낙하']){
  await page.waitForFunction(text=>!document.querySelector('#dodgeBox').hidden&&document.querySelector('#dodgeName').textContent.includes(text),pattern,{timeout:50000});
  console.log('BROWSER_WARNING',await page.locator('#dodgeName').innerText());
 }
 for(let i=0;i<25&&!(observed.has(3)&&observed.has(4));i++)await pause(100);
 assert(statuses.length>20&&statuses.every(s=>s===200),'fixture requests must succeed');
 assert.equal(errors.length,0,errors.join('\n'));
 assert.equal(Object.keys(room.players).length,4);
 assert(observed.has(3)&&observed.has(4),'the client must acknowledge both distinct attack warnings');
 console.log('PASS real Sector X WebGL page, 4 local room slots, warnings and floor-role UI',JSON.stringify({responses:statuses.length,warningSequences:observed.size,roleText}));
}finally{await browser?.close();server.kill();}
