import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {createXRoom,operateXRoom} from '../server/sector-x-room.js';
import {encodeXMotion} from '../dist/sector-x-motion.js';

const port=Number(process.env.QA_BOSS_INPUT_PORT??8119),origin='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,PORT:String(port),UPSTASH_REDIS_REST_URL:'',UPSTASH_REDIS_REST_TOKEN:'',KV_REST_API_URL:'',KV_REST_API_TOKEN:''},stdio:'ignore'});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const motion=(seq)=>encodeXMotion(seq,new Set(['KeyW','ShiftLeft']),0,0,false);
let browser;
try{
 for(let i=0;i<90;i++){try{if((await fetch(origin)).ok)break;}catch{}await pause(80);}
 const start=Date.now();
 const {room,player:host}=createXRoom('SLOWBOSS',start,'HostQA',7);
 const guest=operateXRoom(room,{op:'join',nickname:'PeerQA'},start);
 const peer=room.players[guest.snapshot.you];
 operateXRoom(room,{op:'start',token:host.token},start,true);
 for(const p of [host,peer])operateXRoom(room,{op:'ready',token:p.token},start);
 assert.equal(room.phase,'playing');
 browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:480,height:320}}),errors=[],requests=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(s=>{
  sessionStorage.setItem('gdg.x.coop.session',JSON.stringify(s));
  const raf=window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame=fn=>window.__qaSlowBossRaf?setTimeout(()=>raf(fn),420):raf(fn);
 },{room:room.code,token:host.token,handoff:true});
 let peerSeq=0,peerFrames=0,slow=false,measuring=false;
 await page.route('**/api/sector-x-room',async route=>{
  const body=route.request().postDataJSON();let status=200,value;
  try{
   const now=Date.now();
   if(slow&&body.op==='sync'){
    const next=Array.from({length:5},()=>motion(++peerFrames));
    operateXRoom(room,{op:'sync',token:peer.token,seq:++peerSeq,frames:next},now);
   }else{peer.lastSeen=now;peer.lastInput=now;}
   value=body.op==='config'?{production:false,maxPlayers:4}:operateXRoom(room,body,now);
   if(measuring&&body.op==='sync')requests.push({stop:body.stop===true,frames:body.frames?.length??0,walk:(body.frames??[]).filter(f=>f[1]&1).length});
  }catch(e){status=e.status??500;value={error:e.message};errors.push('fixture HTTP '+status);}
  await route.fulfill({status,json:value});
 });
 await page.goto(origin+'/sector-x-coop.html');
 await page.locator('#introEnter').waitFor({state:'visible',timeout:175000});
 await page.locator('#introEnter').click();
 await page.locator('#intro').waitFor({state:'hidden',timeout:25000});
 await page.waitForFunction(()=>document.hasFocus()&&document.pointerLockElement?.id==='view',{},{timeout:12000});
 await pause(250);
 slow=true;
 await page.evaluate(()=>window.__qaSlowBossRaf=true);
 await pause(600);
 const startZ=host.state.z,peerZ=peer.state.z;measuring=true;
 await page.keyboard.down('KeyW');await pause(2500);await page.keyboard.up('KeyW');
 const result={requests:requests.length,stops:requests.filter(x=>x.stop).length,walkFrames:requests.reduce((n,x)=>n+x.walk,0),hostDistance:startZ-host.state.z,peerDistance:peerZ-peer.state.z,errors};
 console.log('BOSS_SLOW_FOCUSED',JSON.stringify(result));
 assert.equal(errors.length,0);
 assert(result.peerDistance>.5,'the second player must still move normally');
 assert.equal(result.stops,0,'a slow focused frame must not restart the STOP fence');
 // This proves movement is not zero during stalls, not a fixed FPS or speed.
 assert(result.walkFrames>=2&&result.hostDistance>.10,'held WASD must reach authoritative movement despite repeated slow frames');
 // Real pointer loss still must send a STOP and not resume an old held key.
 requests.length=0;
 await page.evaluate(()=>document.exitPointerLock());
 for(let i=0;i<30&&!requests.some(x=>x.stop);i++)await pause(100);
 assert(requests.some(x=>x.stop),'pointer release must still fence input');
 console.log('PASS focused 420ms slow frames + peer motion; real pointer loss still stops');
}finally{await browser?.close();server.kill();}
