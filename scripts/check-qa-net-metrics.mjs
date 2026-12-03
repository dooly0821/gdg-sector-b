// Local-only load reproduction, timed clients over HTTP, controlled Redis REST emulator.
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {fork} from 'node:child_process';
import {createHash} from 'node:crypto';
import {encodeXMotion} from '../dist/sector-x-motion.js';
import {createQaMetrics} from '../dist/qa-net-metrics.js';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const seconds=Number(process.env.QA_SECONDS||45);
assert(seconds>=5&&seconds<=1200);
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
const started=performance.now();
async function request(scope,body){
 const res=await fetch(base+(scope==='boss'?'/api/sector-x-room':'/api/room'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(2500)});
 return {status:res.status,data:await res.json()};
}
async function required(scope,body){const r=await request(scope,body);assert.equal(r.status,200,scope+' '+body.op);return r.data;}
async function reset(){const ack=once(child,'message');child.send('gdg-qa-reset');assert.equal((await ack)[0],'gdg-qa-reset');}
try{
 let ok=false;for(let i=0;i<60;i++){try{ok=(await fetch(base+'/__gdg_qa_metrics',{signal:AbortSignal.timeout(500)})).ok;}catch{}if(ok)break;await sleep(50);}assert(ok);
 console.log(JSON.stringify({type:'setup',serverReadyMs:Math.round(performance.now()-started),redis:'loopback REST emulator with 8–60 ms artificial delays and deterministic conflicts'}));
 for(const [scope,count,level] of [['standard',2,'normal'],['standard',3,'hell'],['standard',4,'hell'],['boss',4,'boss']]){
  const cold=performance.now(),host=await required(scope,{op:'create',nickname:'QA Worker',layoutRevision:4,key}),room=host.snapshot.room;
  const peers=[host];for(let i=1;i<count;i++)peers.push(await required(scope,{op:'join',room,nickname:'QA Worker '+i,layoutRevision:4}));
  await required(scope,{op:'start',room,token:host.token,key,...(scope==='standard'?{level}:{})});
  let warmPhase;for(const p of peers)warmPhase=(await required(scope,{op:'ready',room,token:p.token})).snapshot.phase;
  assert.equal(warmPhase,'playing');
  if(scope==='standard'){const p=peers[0];const first=await required(scope,{op:'sync',room,token:p.token,inputSeq:1,input:{keys:[],yaw:0,pitch:0},commands:[]});assert.equal(first.snapshot.difficulty.level,level);}
  const setupMs=Math.round(performance.now()-cold);
  const client=createQaMetrics();let measured=false;const warmStart=performance.now(),samples=Array.from({length:count},()=>({n:1,frame:0,accepted:0,acts:0,last:0,acks:new Map(),status:{}}));
  async function tick(i){const p=peers[i],s=samples[i],n=++s.n;const yaw=(Math.floor(n/9)+i/4)*.35,keys=[n%21<13?'KeyW':'KeyD',...(n%5<3?['ShiftLeft']:[]),...(n%31===2?['KeyV']:[])];
   const action=n%26===3;if(action)s.acts++;
   if(action&&measured)s.acks.set(s.acts,performance.now());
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
    if(scope==='boss')s.pending=(s.pending??[]).filter(f=>f[0]>snap.frameAccepted);
    if(measured&&s.last)client.add(scope,'snapshotGapMs',now-s.last);
    s.last=measured?now:0;const ack=scope==='boss'?snap.useAck:snap.ack;
    for(const [id,at] of s.acks)if(id<=ack){client.add(scope,'actionAckMs',now-at);s.acks.delete(id);}
   }
  }
  while(performance.now()-warmStart<4000){await Promise.all(peers.map((_,i)=>tick(i)));await sleep(90);}
  const warmupMs=Math.round(performance.now()-warmStart);
  await reset();measured=true;const steady=performance.now();
  await Promise.all(peers.map(async(_,i)=>{await sleep(i*11);while(performance.now()-steady<1000*seconds){const at=performance.now();await tick(i);await sleep(Math.max(8,105-(performance.now()-at)));}}));
  const server=await(await fetch(base+'/__gdg_qa_metrics')).json(),snap=client.snapshot();
  assert(server[scope+'.syncCasMs']?.count>0);assert(snap[scope+'.requestMs']?.count>=count*10);
  console.log(JSON.stringify({type:'wall_clock_http_clients_no_rendering',scope,players:count,level,setupMs,warmupMs,steadyMs:Math.round(performance.now()-steady),statusByClient:samples.map(p=>p.status),server,client:snap}));
  await Promise.allSettled(peers.map(p=>request(scope,{op:'leave',room,token:p.token})));
 }
}finally{child.kill();redis.close();}
