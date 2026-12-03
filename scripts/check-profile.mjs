import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyHellClear,profileRequest,normalizeAccessCode,lobbyProof} from '../server/profile.js';
import {roomStorageKey} from '../server/room-service.js';
assert.equal(roomStorageKey('GDGS22'),'gdg:coop:v2:GDGS22');
assert.equal(roomStorageKey('GDGS22','preview'),'gdg:preview:coop:v2:GDGS22');
const key='a'.repeat(64),other='b'.repeat(64),token='c'.repeat(48),guest='d'.repeat(48);
const room={code:'GDGS22',chatEpoch:'epoch',phase:'complete',host:'a',shared:{difficultyLevel:'hell',startCount:2,states:Array(40).fill('DELIVERED')},players:{a:{id:'a',token,name:'TEST'},b:{id:'b',token:guest,name:'GUEST'}}};
const data=new Map();const write=()=>data.set('room:GDGS22',JSON.stringify(room));write();
const redis=async cmd=>{if(cmd[0]==='GET')return data.get(cmd[1])??null;if(cmd[0]==='SET'){if(cmd[3]==='NX'&&data.has(cmd[1]))return null;data.set(cmd[1],cmd[2]);return 'OK';}if(cmd[0]==='EVAL'){const [,,,receipt,code,c,v]=cmd;if(data.has(receipt))return [1,data.get(receipt)];if(data.has(code))return [0];data.set(code,v);data.set(receipt,c);return [1,c];}throw Error('unexpected');};
let counter=0;const query=body=>profileRequest(body,{redis,prefix:'test:',now:123,roomKey:code=>'room:'+code,generate:()=> (++counter).toString(16).padStart(32,'0')});
assert.equal((await query({op:'status',key})).hellUnlocked,false);
const claim={op:'claim',key,room:room.code,token};
const issued=await query(claim);assert.match(issued.code,/^X-(?:[A-F0-9]{8}-){3}[A-F0-9]{8}$/);
assert.equal((await query(claim)).code,issued.code);
assert.equal((await query({op:'status',key})).hellUnlocked,false);
assert.equal(normalizeAccessCode(issued.code.toLowerCase()),issued.code);
assert.equal((await query({op:'redeem',key,code:issued.code})).hellUnlocked,true);
assert.equal((await query({op:'status',key})).unlockedAt,123);
assert.equal((await query({op:'redeem',key:other,code:issued.code})).hellUnlocked,true);
assert.notEqual((await query({...claim,token:guest})).code,issued.code);
await assert.rejects(()=>query({...claim,token:'e'.repeat(48)}),{status:401});
await assert.rejects(()=>query({op:'redeem',key,code:'X-'+'f'.repeat(32)}),{status:404});
for(const [n,quota] of [[2,40],[3,50],[4,70]]){const r=JSON.parse(JSON.stringify(room));r.shared.startCount=n;r.shared.states=Array(quota).fill('DELIVERED');assert.equal(verifyHellClear(r,token).quota,quota);for(const level of ['easy','normal','hard']){r.shared.difficultyLevel=level;assert.throws(()=>verifyHellClear(r,token),{status:409});}r.shared.difficultyLevel='hell';r.shared.states[0]='AVAILABLE';assert.throws(()=>verifyHellClear(r,token),{status:409});}
room.phase='lobby';write();const auth={op:'authorizeRoom',key,room:room.code,token};
await assert.rejects(()=>query({...auth,token:guest}),{status:403});
assert.equal((await query(auth)).hostAuthorized,true);
assert.equal((await query({...auth,op:'roomStatus',key:other,token:guest})).hostAuthorized,true);
room.host='b';write();assert.equal((await query({...auth,op:'roomStatus',token:guest})).hostAuthorized,false);
room.phase='playing';write();await assert.rejects(()=>query({...auth,token:guest}),{status:409});
console.log('PASS: random access codes, idempotent issue, code redemption, host-only lobby grant, host transfer and preview isolation');

// Isolated test invitation; never redeem or expose the real production code.
const sample='X-11111111-22222222-33333333-44444444',sampleDigest=createHash('sha256').update(sample).digest('hex'),invites=new Map();
const opRedis=async cmd=>{if(cmd[0]==='GET')return invites.get(cmd[1])??null;if(cmd[0]==='EVAL'){const [,,,owner,profile,id,record]=cmd;const old=invites.get(owner);if(old&&old!==id)return 0;invites.set(owner,id);if(!invites.has(profile))invites.set(profile,record);return 1;}throw Error('unexpected operator command');};
const invite=(key,prefix='gdg:progress:v1:')=>profileRequest({op:'redeem',key,code:sample},{redis:opRedis,prefix,now:456,operatorCodeDigest:sampleDigest});
await assert.rejects(()=>invite(key,'gdg:preview:progress:v1:'),{status:404});
assert.equal((await invite(key)).source,'operator-invite');
assert.equal((await invite(key)).unlockedAt,456);
await assert.rejects(()=>invite(other),{status:409});
assert.equal((await profileRequest({op:'status',key},{redis:opRedis,prefix:'gdg:progress:v1:'})).hellUnlocked,true);
console.log('PASS: operator invitation production-only and first-browser binding');

const opStatus=(key,prefix='gdg:progress:v1:')=>profileRequest({op:'operatorStatus',key},{redis:opRedis,prefix,operatorCodeDigest:sampleDigest});
assert.equal((await opStatus(key)).operatorAuthorized,true);
assert.equal((await opStatus(other)).operatorAuthorized,false);
assert.equal((await opStatus(key,'gdg:preview:progress:v1:')).operatorAuthorized,false);
console.log('PASS operator status distinguishes saved personal unlock from owner binding');
