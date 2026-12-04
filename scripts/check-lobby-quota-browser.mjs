import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';

const origin='http://127.0.0.1:8095';
const server=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,PORT:'8095',UPSTASH_REDIS_REST_URL:'',UPSTASH_REDIS_REST_TOKEN:'',KV_REST_API_URL:'',KV_REST_API_TOKEN:''},stdio:'ignore'});
let browser;
try{
 for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(r=>setTimeout(r,80));}
 browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage();
 const serverRows=[1,2,3].map(i=>({id:'GDGS'+(21+i),name:'서버 0'+i,count:0,max:4,phase:'empty',joinable:true}));
 let blocked=false,lists=0;
 await page.route('**/api/room',async route=>{
  assert.equal(route.request().postDataJSON().op,'list');
  lists++;
  if(blocked)await route.fulfill({status:503,json:{error:'storage failed',storageIssue:'request-quota'}});
  else await route.fulfill({json:{servers:serverRows}});
 });
 await page.goto(origin);
 await page.locator('.mode-coop').click();
 await page.waitForFunction(()=>!document.querySelector('#server-join').disabled);
 assert.equal(await page.locator('.public-server').count(),3);
 blocked=true;
 await page.locator('[data-action="coop-refresh"]').click();
 await page.waitForFunction(()=>document.querySelector('#coop-notice').textContent.includes('한도'));
 assert(await page.locator('#server-join').isDisabled());
 assert(await page.locator('#server-quick').isDisabled());
 assert.equal(await page.locator('.public-server').count(),0);
 const n=lists;await page.locator('[data-action="coop-refresh"]').click();assert.equal(lists,n);
 blocked=false;
 await page.waitForFunction(()=>!document.querySelector('#server-join').disabled,null,{timeout:30000});
 assert(await page.locator('#server-quick').isEnabled());
 assert.equal(await page.locator('.public-server').count(),3);
 console.log('PASS live lobby UI: quota disables both admission controls and stale rows, cools down manual refresh, and restores controls after success');
}finally{await browser?.close();server.kill();}
