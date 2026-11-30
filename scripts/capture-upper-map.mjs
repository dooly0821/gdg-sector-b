import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
const root=resolve('dist'),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.glb':'model/gltf-binary'};
const server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://localhost'),path=resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!path.startsWith(root+'/'))throw Error('path');res.setHeader('Content-Type',mime[extname(path)]??'application/octet-stream');res.end(await readFile(path));}catch{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage({viewport:{width:1440,height:810}});page.setDefaultTimeout(120000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>localStorage.setItem('gdg.settings',JSON.stringify({quality:'BALANCED',scale:1,audio:false,difficulty:'hard'})));
 await page.route('**/app.js*',async route=>{const res=await route.fetch();await route.fulfill({response:res,body:(await res.text())+'\n;window.captureQA={routes:()=>worlds[0].blocks.filter(b=>b[6]==="upper-deck").map(b=>b[9]),view:(p,target)=>{cancelAnimationFrame(raf);Object.assign(session,{x:p[0],y:p[1],z:p[2],vx:0,vy:0,vz:0,haunt:[],flashlight:true,flashAmount:1,yaw:Math.atan2(p[0]-target[0],p[2]-target[2]),pitch:Math.atan2(target[1]-p[1]-CONFIG.eye,Math.hypot(p[0]-target[0],p[2]-target[2]))});session.renderPrevious=null;const eye=[session.x,session.y+CONFIG.eye,session.z],f=forward(session),pose=choreography(session,eye,false,false,false,session.elapsed,f),l=worldLighting(session);Object.assign(pose,{gridPower:l.power,ambientBoost:l.ambientBoost,softwareLight:l.softwareLight,zonePowers:zonePowers(session),localPower:zonePower(session,session.x,session.z),flashlight:1,actors:[...lockerLayers(session,LOCKER_DOOR_GROUP)]});renderer.render(eye,f,parcelPositions(session,pose.hidden,Boolean(renderer.gl)),pose,1);renderer.gl?.finish();return {p,target,gl:!!renderer.gl};}};'});});
 await page.goto('http://127.0.0.1:'+server.address().port);await page.click('#start');await page.locator('[data-action="solo-difficulty-hard"]').click();await page.locator('[data-action="solo-confirm"]').click();
 await page.waitForFunction(()=>!document.querySelector('#play').hidden&&document.querySelector('#loading').hidden&&!!window.captureQA);
 const routes=await page.evaluate(()=>captureQA.routes());const r=routes.find(x=>x.id==='D-02-upper'),third=routes.find(x=>x.parent===r?.id);assert(r&&third,'third-floor route missing');
 await mkdir('qa-captures',{recursive:true});
 const shots=[
 ['01-ground-2f',[r.stairs[0].entry[0],0,r.stairs[0].entry[1]],[(r.deck[0]+r.deck[2])/2,3.5,(r.deck[1]+r.deck[3])/2]],
 ['02-second-floor',[(r.deck[0]+r.deck[2])/2,r.top,r.deck[1]+1.5],[(third.deck[0]+third.deck[2])/2,third.top,(third.deck[1]+third.deck[3])/2]],
 ['03-third-floor',[(third.deck[0]+third.deck[2])/2,third.top,third.deck[1]+1.2],[(r.deck[0]+r.deck[2])/2,r.top,(r.deck[1]+r.deck[3])/2]]
 ];
 for(const [name,p,target] of shots){const state=await page.evaluate(([p,target])=>captureQA.view(p,target),[p,target]);assert(state.gl);await page.screenshot({path:'qa-captures/'+name+'.png'});console.log('CAPTURE_OK',name,JSON.stringify(state));}
 console.log('CAPTURE_ERRORS',JSON.stringify(errors));assert.equal(errors.length,0);
}finally{await browser.close();server.close();}
