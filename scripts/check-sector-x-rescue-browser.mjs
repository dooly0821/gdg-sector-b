import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {createXRoom,operateXRoom} from '../server/sector-x-room.js';

const origin='http://127.0.0.1:8096',start=Date.now();
const server=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,PORT:'8096',UPSTASH_REDIS_REST_URL:'',UPSTASH_REDIS_REST_TOKEN:'',KV_REST_API_URL:'',KV_REST_API_TOKEN:''},stdio:'ignore'});
let browser;
try{
 for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(r=>setTimeout(r,80));}
 const {room,player:host}=createXRoom('RE5C0EA1',start,'Rescuer',17);
 for(let i=1;i<4;i++)operateXRoom(room,{op:'join',nickname:'Peer'+i},start);
 const peers=Object.values(room.players).slice(1);
 operateXRoom(room,{op:'start',token:host.token},start,true);
 for(const p of Object.values(room.players))operateXRoom(room,{op:'ready',token:p.token},start);
 browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:600,height:420}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(s=>sessionStorage.setItem('gdg.x.coop.session',JSON.stringify(s)),{room:room.code,token:host.token,handoff:true});
 await page.route('**/api/sector-x-room',async route=>{
  const body=route.request().postDataJSON(),now=Date.now();
  for(const p of peers){p.lastSeen=now;p.lastInput=now;}
  try{await route.fulfill({json:body.op==='config'?{production:false,maxPlayers:4}:operateXRoom(room,body,now)});}
  catch(e){await route.fulfill({status:e.status??500,json:{error:e.message}});}
 });
 await page.goto(origin+'/sector-x-coop.html');
 await page.locator('#introEnter').waitFor({state:'visible',timeout:120000});
 await page.locator('#introEnter').click();
 await page.waitForFunction(()=>document.body.classList.contains('playingX'),null,{timeout:25000});
 assert(await page.locator('#xRescueMarkers').isHidden());
 const [near,up]=peers;
 for(const [p,x,y,z] of [[near,host.state.x,0,host.state.z-1.3],[up,-39,9,90]]){
  Object.assign(p.state,{x,y,z,grounded:true});p.hp=0;
 }
 const row=page.locator('.xRescueMarker:not([hidden])');
 await page.waitForFunction(()=>[...document.querySelectorAll('.xRescueMarker:not([hidden])')].some(n=>n.textContent.includes('Peer1 · 1층')&&n.textContent.includes('E 1.3초')),null,{timeout:25000});
 await page.waitForFunction(()=>[...document.querySelectorAll('.xRescueMarker.edge:not([hidden])')].some(n=>n.textContent.includes('Peer2 · 3층')),null,{timeout:25000});
 assert.equal(await row.count(),2);
 // The server-time integration test separately checks the 78 actual hold ticks.
 // Here confirm that progress and a recovery from the latest room state reach the browser.
 near.hp=50;up.hp=50;
 await page.locator('#xRescueMarkers').waitFor({state:'hidden',timeout:16000});
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS four-player WebGL rescue marker: near/far floors, direction label, E timing, cleanup of both markers after revive snapshots');
}finally{await browser?.close();server.kill();}
