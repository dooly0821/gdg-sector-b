import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRoom,operateRoom,serializeRoom} from '../server/room-core.js';
import {requestTeamChat} from '../server/team-chat.js';
const container=process.env.REDIS_CONTAINER,run=(...args)=>execFileSync('docker',['exec',container,'redis-cli','--json',...args.map(String)],{encoding:'utf8',maxBuffer:4*1024*1024});
const redis=async cmd=>JSON.parse(run(...cmd)),key=code=>'test:room:'+code,error=(m,status)=>Object.assign(Error(m),{status});
let now=1795757883000;const {room,player}=createRoom('CHAT23',now,'작업자A'),tokens=[player.token];for(let i=1;i<4;i++)tokens.push(operateRoom(room,{op:'join',nickname:'작업자'+i},now).token);
operateRoom(room,{op:'start',token:tokens[0]},now);for(const token of tokens)operateRoom(room,{op:'ready',token},now);
const original=serializeRoom(room);await redis(['SET',key(room.code),original]);
const chat=(i,op,extra={})=>requestTeamChat({op,room:room.code,token:tokens[i],...extra},{redis,key,error,now});
const id='message-id-123456';let r=await chat(0,'send',{text:'택배 <script> 집었어',id});assert.equal(r.ack,id);assert.equal(r.messages[0].name,'작업자A');assert.equal(r.messages[0].text,'택배 <script> 집었어');
assert.equal((await chat(0,'send',{text:'택배 <script> 집었어',id})).messages.length,1);
await assert.rejects(chat(0,'send',{text:'도배',id:'another-message-123'}),e=>e.status===429);
await assert.rejects(requestTeamChat({op:'read',room:room.code,token:'x'.repeat(48)},{redis,key,error,now}),e=>e.status===401);
for(let i=1;i<4;i++)assert.equal((await chat(i,'read')).messages[0].text,'택배 <script> 집었어');
for(let round=0;round<8;round++){now+=1250;await Promise.all(tokens.map((_,i)=>chat(i,'send',{text:'팀'+i+' '+round,id:'round-message-'+round+'-'+i+'-123'})));}
r=await chat(2,'read');assert.equal(r.messages.length,30);assert.equal(new Set(r.messages.map(m=>m.seq)).size,30);assert.equal((await chat(2,'read',{after:r.messages.at(-1).seq})).messages.length,0);
assert.equal(await redis(['GET',key(room.code)]),original,'chat never mutates game room JSON');
const newRoom=createRoom(room.code,now,'신규작업자').room;newRoom.phase='playing';const newP=Object.values(newRoom.players)[0];await redis(['SET',key(room.code),serializeRoom(newRoom)]);
const clean=await requestTeamChat({op:'read',room:room.code,token:newP.token},{redis,key,error,now});assert.equal(clean.messages.length,0);await assert.rejects(chat(0,'read'),e=>e.status===401);
console.log('PASS real Redis: four-player isolated chat, authorization, duplicate sends, rate limit, 30-message bound, fresh-room isolation, byte-identical game state');

// All public storage key versions, player counts, room phases and access scopes
// run only against the disposable Redis service, never public production rooms.
const {roomStorageKey}=await import('../server/room-service.js');
const {PUBLIC_SERVERS}=await import('../dist/public-servers.js');
const {createSyncEngine}=await import('../server/room-sync.js');
for(const count of [2,3,4]){
 const fixtures=[];
 for(const {id:code} of PUBLIC_SERVERS){
  let t=1795758000000;const {room,player}=createRoom(code,t,'QA'+code+'0');const tokens=[player.token];
  for(let i=1;i<count;i++)tokens.push(operateRoom(room,{op:'join',nickname:'QA'+code+i},t).token);
  const k=roomStorageKey(code),ctx={redis,key:roomStorageKey,error,now:t};await redis(['DEL',k,k+':team-chat']);await redis(['SET',k,serializeRoom(room)]);
  const request=(token,op,extra={},at=t)=>requestTeamChat({op,room:code,token,...extra},{...ctx,now:at});
  await assert.rejects(request(tokens[0],'read'),e=>e.status===409);
  operateRoom(room,{op:'start',token:tokens[0],level:'normal'},t);await redis(['SET',k,serializeRoom(room)]);await assert.rejects(request(tokens[0],'read'),e=>e.status===409);
  for(const token of tokens)operateRoom(room,{op:'ready',token},t);room.shared.hauntDirector.delay=1e6;room.shared.haunt=[];await redis(['SET',k,serializeRoom(room)]);
  const engine=createSyncEngine({read:()=>redis(['GET',k]),compare:async(_,before,next)=>redis(['EVAL',"local cur=redis.call('GET',KEYS[1]);if cur~=ARGV[1] then return {2,cur} end;redis.call('SET',KEYS[1],ARGV[2]);return {1}",1,k,before,next]),operate:operateRoom,serialize:serializeRoom,error,clock:()=>t,sleep:async()=>{},random:()=>.5});
  fixtures.push({code,k,room,tokens,request,engine,advance:ms=>t+=ms});
 }
 for(let i=0;i<fixtures.length;i++){const a=fixtures[i],b=fixtures[(i+1)%fixtures.length];await assert.rejects(a.request(b.tokens[0],'read'),e=>e.status===401);}
 for(let round=0;round<5;round++){
  await Promise.all(fixtures.map(async a=>{
   const t=a.advance(1250);
   const sync=a.tokens.map(token=>a.engine.sync(a.k,{}, {op:'sync',token,inputSeq:round+1,input:{keys:[],yaw:0,pitch:0},commands:[]}));
   const sends=a.tokens.map((token,i)=>a.request(token,'send',{text:a.code+' '+round+' '+i,id:'matrix-'+a.code+'-'+round+'-'+i+'-123'},t));
   const results=await Promise.all([...sync,...sends]);assert(results.slice(0,count).every(r=>r.snapshot.inputAck===round+1&&r.snapshot.phase==='playing'&&r.snapshot.players.length===count));
   assert(results.slice(count).every(r=>r.ack));
  }));
 }
 for(const a of fixtures){
  const t=a.advance(10),before=await redis(['GET',a.k]);
  for(const token of a.tokens){const r=await a.request(token,'read',{},t);assert.equal(r.messages.length,count*5);assert(r.messages.every(m=>m.text.startsWith(a.code)));assert.equal(new Set(r.messages.map(m=>m.seq)).size,count*5);}
  assert.equal(await redis(['GET',a.k]),before);
  await assert.rejects(a.request(a.tokens[0],'read',{},t+91000),e=>e.status===401);
  const leaving=JSON.parse(before);delete leaving.players[Object.keys(leaving.players)[0]];await redis(['SET',a.k,serializeRoom(leaving)]);await assert.rejects(a.request(a.tokens[0],'read',{},t),e=>e.status===401);
  leaving.phase='complete';await redis(['SET',a.k,serializeRoom(leaving)]);await assert.rejects(a.request(a.tokens[1],'read',{},t),e=>e.status===409);
  console.log('CHAT_MATRIX_OK',a.code,count,'sync+send, scope, lifecycle, expired/left membership');
 }
}

 // Real Redis: transfer must write both room states or neither.
{
 const {commitSectorXScript,selectSectorX,buildSectorXTransfer}=await import('../server/sector-x-handoff.js');
 const {serializeXRoom}=await import('../server/sector-x-room.js');
 const t=Date.now(),{room,player}=createRoom('GDGS22',t,'HOST',4);
 operateRoom(room,{op:'join',nickname:'GUEST',layoutRevision:4},t);
 selectSectorX(room,player.token,true);
 const original=serializeRoom(room),x=buildSectorXTransfer(room,player.token,true,'AABBCCDD',t),next=serializeRoom(room),boss=serializeXRoom(x);
 const k='test:x:source',lock=k+':lock',target='test:x:target',lease='lease';
 await redis(['SET',k,original]);await redis(['SET',lock,lease]);
 const commit=owner=>redis(['EVAL',commitSectorXScript,3,lock,k,target,owner,next,boss,t,7200]);
 assert.equal(await commit('wrong'),-1);assert.equal(await redis(['GET',k]),original);assert.equal(await redis(['GET',target]),null);
 const active=JSON.stringify({phase:'playing',lastTick:t});await redis(['SET',target,active]);
 assert.equal(await commit(lease),0);assert.equal(await redis(['GET',k]),original);assert.equal(await redis(['GET',target]),active);
 await redis(['SET',target,JSON.stringify({phase:'complete',lastTick:t})]);
 assert.equal(await commit(lease),1);assert.equal(await redis(['GET',k]),next);assert.equal(await redis(['GET',target]),boss);assert.equal(await redis(['GET',lock]),null);
 assert.equal(await commit(lease),-1);
 await redis(['DEL',k,target,lock]);
 console.log('PASS Sector X atomic Redis transfer, lease rejection, active room preservation, no duplicate commit');
}

 // Real Redis: multi-browser operator grants using a synthetic digest only.
{
 const {profileRequest}=await import('../server/profile.js');
 const {operatorBrowserKey}=await import('../server/sector-x-access.js');
 const {createHash}=await import('node:crypto');
 const hash=s=>createHash('sha256').update(s).digest('hex'),prefix='gdg:progress:v1:',sample='X-AAAA1111-BBBB2222-CCCC3333-DDDD4444',digest=hash(sample);
 const keys=['1','2','3'].map(s=>hash('operator-multi-browser-test-'+s));
 const ids=keys.map(hash),owner=prefix+'operator-owner:'+digest;
 const cleanup=[owner,...ids.flatMap(id=>[prefix+'profile:'+id,operatorBrowserKey(prefix,digest,id)])];
 await redis(['DEL',...cleanup]);
 try{
  await redis(['SET',owner,ids[0]]);await redis(['SET',prefix+'profile:'+ids[0],JSON.stringify({hellUnlocked:true})]);
  const q=(key,op,extra={})=>profileRequest({key,op,...extra},{redis,prefix,operatorCodeDigest:digest});
  assert.equal((await q(keys[0],'operatorStatus')).operatorAuthorized,true);
  assert.equal((await q(keys[1],'operatorStatus')).operatorAuthorized,false);
  await Promise.all(keys.slice(0,2).map(key=>q(key,'redeem',{code:sample})));
  for(const key of keys.slice(0,2))assert.equal((await q(key,'operatorStatus')).operatorAuthorized,true);
  await redis(['SET',prefix+'profile:'+ids[2],JSON.stringify({hellUnlocked:true})]);
  assert.equal((await q(keys[2],'operatorStatus')).operatorAuthorized,false);
  await assert.rejects(q(keys[2],'redeem',{code:'X-FFFFFFFF-FFFFFFFF-FFFFFFFF-FFFFFFFF'}),{status:404});
  assert.equal(await redis(['GET',owner]),ids[0]);
  console.log('PASS Sector X operator multi-browser grants, legacy owner retained, ordinary unlock denied (real Redis)');
 }finally{await redis(['DEL',...cleanup]);}
}

// Retention policy is verified against the actual production Lua scripts,
// using only disposable Redis test keys. No production network requests.
{
 const {roomRetentionSeconds,roomCommitScript,roomSyncCasScript,bossCommitScript,bossSyncCasScript}=await import('../server/room-retention.js');
 const {createXRoom,operateXRoom,serializeXRoom}=await import('../server/sector-x-room.js');
 for(const phase of ['lobby','loading','playing','failed','complete','sector-x'])assert.equal(roomRetentionSeconds({phase}),300);
 assert.equal(roomRetentionSeconds({phase:'closed'}),0);
 const k='test:retention:general',lock=k+':lock',chat=k+':team-chat',xk='test:retention:boss';
 const ttl=async key=>{const n=await redis(['TTL',key]);assert(n>=295&&n<=300,'sliding five-minute TTL: '+n);};
 try{
  let t=Date.now(),{room,player}=createRoom('ABC234',t,'QA1');
  const guest=operateRoom(room,{op:'join',nickname:'QA2'},t).token;
  const before=serializeRoom(room);
  await redis(['SET',k,before,'EX',60]);await redis(['SET',chat,'chat']);
  await redis(['SET',lock,'owner']);
  operateRoom(room,{op:'leave',token:guest},t+1);
  const remaining=serializeRoom(room);
  assert.equal(roomRetentionSeconds(room),300);
  assert.equal(await redis(['EVAL',roomCommitScript,3,lock,k,chat,'owner',remaining,roomRetentionSeconds(room)]),1);
  await ttl(k);assert.equal(await redis(['GET',chat]),'chat');
  await redis(['EXPIRE',k,60]);
  assert.deepEqual(await redis(['EVAL',roomSyncCasScript,3,lock,k,chat,remaining,remaining,300]),[1]);await ttl(k);
  operateRoom(room,{op:'leave',token:player.token},t+2);assert.equal(room.phase,'closed');
  await redis(['SET',lock,'new-owner']);
  assert.equal(await redis(['EVAL',roomCommitScript,3,lock,k,chat,'stale',serializeRoom(room),0]),0);
  assert.equal(await redis(['GET',k]),remaining);
  assert.equal(await redis(['EVAL',roomCommitScript,3,lock,k,chat,'new-owner',serializeRoom(room),0]),1);
  assert.equal(await redis(['GET',k]),null);assert.equal(await redis(['GET',chat]),null);assert.equal(await redis(['GET',lock]),null);
  const replacement=serializeRoom(createRoom('ABC234',t+3,'NEW').room);
  await redis(['SET',k,replacement,'EX',300]);
  assert.deepEqual(await redis(['EVAL',roomSyncCasScript,3,lock,k,chat,remaining,serializeRoom(room),0]),[2,replacement]);
  assert.equal(await redis(['GET',k]),replacement);
  const {room:x,player:xp}=createXRoom('AABBCCDD',t,'QA1');
  const xguest=operateXRoom(x,{op:'join',nickname:'QA2'},t).token;
  const xb=serializeXRoom(x);await redis(['SET',xk,xb,'EX',60]);
  operateXRoom(x,{op:'leave',token:xguest},t+1);const xr=serializeXRoom(x);
  assert.equal(await redis(['EVAL',bossCommitScript,1,xk,xb,xr,roomRetentionSeconds(x)]),1);await ttl(xk);
  await redis(['EXPIRE',xk,60]);assert.deepEqual(await redis(['EVAL',bossSyncCasScript,1,xk,xr,xr,300]),[1]);await ttl(xk);
  operateXRoom(x,{op:'leave',token:xp.token},t+2);assert.equal(x.phase,'closed');
  assert.equal(await redis(['EVAL',bossCommitScript,1,xk,xr,serializeXRoom(x),0]),1);assert.equal(await redis(['GET',xk]),null);
  const xnew=serializeXRoom(createXRoom('11223344',t+3,'NEW').room);await redis(['SET',xk,xnew,'EX',300]);
  assert.deepEqual(await redis(['EVAL',bossSyncCasScript,1,xk,xr,serializeXRoom(x),0]),[2,xnew]);
  assert.equal(await redis(['GET',xk]),xnew);
  console.log('PASS real Redis: sliding 300s TTL, remaining members preserved, final leave deletes immediately, stale CAS cannot delete replacement room');
 }finally{await redis(['DEL',k,lock,chat,xk]);}
}

 // Macro piggyback: 2/3/4 workers, no extra action, text rejected, bounded lifespan.
 {
 const {MACROS,queueMacro,pendingMacro}=await import('../dist/team-macro.js');
 assert.equal(MACROS.length,8);
 for(const count of [2,3,4]){
  let t=1000000;const {room:r,player}=createRoom('ABC234',t,'QA0'),tokens=[player.token];
  for(let i=1;i<count;i++)tokens.push(operateRoom(r,{op:'join',nickname:'QA'+i},t).token);
  operateRoom(r,{op:'start',token:tokens[0]},t);for(const token of tokens)operateRoom(r,{op:'ready',token},t);
  r.shared.hauntDirector.delay=1e6;
  const sync=(i,extra={})=>operateRoom(r,{op:'sync',token:tokens[i],input:{keys:[],yaw:0,pitch:0},...extra},t).snapshot;
  const c={snapshot:sync(0)};assert(queueMacro(c,0,t));const first=pendingMacro(c,t);assert.deepEqual(first.macro,[1,0]);
  c.snapshot=sync(0,first);assert.equal(c.snapshot.macroAck,1);assert.deepEqual(pendingMacro(c,t),{});
  const seen=sync(1).players.find(p=>p.id===player.id);assert.deepEqual(seen.macro,[0,t+3000]);assert.equal(sync(1).chatAvailable,false);
  t+=100;sync(0,{macro:[2,1]});assert.equal(player.macro[0],0);sync(0,{macro:[3,'arbitrary']});assert.equal(player.macroAck,2);
  t+=400;sync(0,{macro:[3,6]});assert.equal(player.macro[0],6);const until=player.macro[1];t+=100;sync(0,{macro:[3,6]});assert.equal(player.macro[1],until);
  r.events=[{seq:1,type:'notice',at:t-11000},{seq:2,type:'notice',at:t}];sync(1);assert.deepEqual(r.events.map(e=>e.seq),[2]);
  t=until+1;for(let i=0;i<count;i++)sync(i);assert(!('macro' in player));assert(!('macro' in sync(1).players.find(p=>p.id===player.id)));
 }
 console.log('PASS general macro: 2–4 workers, fixed vocabulary, dedup, rate limit, expiry, obsolete event removal');
 }

 // Retired endpoint must return terminal status without Redis credentials.
 {const {default:handler}=await import('../api/chat.js');let status,payload;
  await handler({method:'POST',body:{op:'read'}},{setHeader(){},status(n){status=n;return this;},json(v){payload=v;}});
  assert.equal(status,409);assert(payload.error.includes('매크로'));
  console.log('PASS retired chat route stops cached clients without Redis');
 }

{
 const {MACROS,normalizeMacro,acceptMacro,pruneMacros,publicMacro,queueMacro,pendingMacro,saveMacroSlots,loadMacroSlots}=await import('../dist/team-macro.js');
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 const custom=[...MACROS];custom[0]='살려줘!!';
 assert.deepEqual(saveMacroSlots(custom,storage),custom);assert.deepEqual(loadMacroSlots(storage),custom);
 assert.equal(normalizeMacro('a'.repeat(25)),null);assert.equal(normalizeMacro('   '),null);
 const player={},client={snapshot:{phase:'playing'}};
 assert(queueMacro(client,0,1000));assert.deepEqual(pendingMacro(client,1000).macro,[1,0,'살려줘!!']);
 acceptMacro(player,pendingMacro(client,1000).macro,1000);assert.deepEqual(publicMacro(player,1000).macro,[0,4000,'살려줘!!']);
 assert(!queueMacro(client,0,1499));assert(queueMacro(client,0,1500));acceptMacro(player,pendingMacro(client,1500).macro,1500);
 assert.deepEqual(player.macro,[0,4500,'살려줘!!']);assert.equal(player.macroAck,2);
 acceptMacro(player,[3,0,'x'.repeat(25)],2000);assert.equal(player.macroAck,2);
 pruneMacros({player},4500);assert(!player.macro);assert.equal(player.macroAck,2);
 saveMacroSlots(MACROS,storage);console.log('PASS custom macro settings, 500ms repeats, single transient phrase and validation');
}
