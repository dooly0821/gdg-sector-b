import assert from 'node:assert/strict';
import {verifyHellClear,profileRequest} from '../server/profile.js';
import {roomStorageKey} from '../server/room-service.js';
assert.equal(roomStorageKey('GDGS22'),'gdg:coop:v2:GDGS22');
assert.equal(roomStorageKey('GDGS23'),'gdg:coop:v1:GDGS23');
assert.equal(roomStorageKey('GDGS22','preview'),'gdg:preview:coop:v2:GDGS22');
const key='a'.repeat(64),other='b'.repeat(64),token='c'.repeat(48);
const room={code:'GDGS22',chatEpoch:'epoch',phase:'complete',shared:{difficultyLevel:'hell',startCount:2,states:Array(40).fill('DELIVERED')},players:{a:{id:'a',token,name:'TEST'}}};
const data=new Map([['room:GDGS22',JSON.stringify(room)]]);
const redis=async cmd=>{if(cmd[0]==='GET')return data.get(cmd[1])??null;if(cmd[0]==='EVAL'){const [,,,k,r,id,val]=cmd,owner=data.get(r);if(owner&&owner!==id)return [0];data.set(r,id);if(!data.has(k))data.set(k,val);return [1,data.get(k)];}throw Error('unexpected command');};
const query=(body,now=123)=>profileRequest(body,{redis,prefix:'test:',now,roomKey:code=>'room:'+code});
assert.equal((await query({op:'status',key})).hellUnlocked,false);
const claim={op:'claim',key,room:room.code,token};
assert.equal((await query(claim)).hellUnlocked,true);
assert.equal((await query({op:'status',key})).unlockedAt,123);
assert.equal((await query(claim,456)).unlockedAt,123);
await assert.rejects(()=>query({...claim,key:other}),{status:409});
await assert.rejects(()=>query({...claim,token:'d'.repeat(48)}),{status:401});
await assert.rejects(()=>query({...claim,key:'bad'}),{status:400});
for(const [n,quota] of [[2,40],[3,50],[4,70]]){
 const r=JSON.parse(JSON.stringify(room));r.shared.startCount=n;r.shared.states=Array(quota).fill('DELIVERED');
 assert.equal(verifyHellClear(r,token).quota,quota);
 for(const level of ['easy','normal','hard']){r.shared.difficultyLevel=level;assert.throws(()=>verifyHellClear(r,token),{status:409});}
 r.shared.difficultyLevel='hell';r.shared.states[0]='AVAILABLE';assert.throws(()=>verifyHellClear(r,token),{status:409});
}
console.log('PASS: persistent hell record, replay and token checks, production/preview namespace separation');
