import assert from 'node:assert/strict';
import {redisREST,storageIssueField} from '../server/redis-rest.js';
const config={url:'https://redis.invalid',token:'secret'};
const response=(status,body={})=>new Response(JSON.stringify(body),{status});
async function caseFor(cmd,replies,result){
 const codes=[];let calls=0;
 const options={timeout:3000,sleep:async()=>{},fetcher:async()=>{const r=replies[calls++];codes.push(r.status);return r;}};
 if(typeof result==='string')await assert.rejects(redisREST(config,cmd,options),e=>e.status===503&&storageIssueField(e).storageIssue===result&&!e.message.includes('secret'));
 else assert.deepEqual(await redisREST(config,cmd,options),result);
 assert.equal(calls,replies.length);
}
await caseFor(['MGET','a','b'],[response(503),response(200,{result:[null,null]})],[null,null]);
await caseFor(['GET','a'],[response(502),response(503)],'upstream-unavailable');
await caseFor(['GET','a'],[response(429)],'rate-limited');
await caseFor(['GET','a'],[response(401)],'authorization');
await caseFor(['GET','a'],[new Response('{}',{status:503,headers:{'Retry-After':'4'}})],'upstream-unavailable');
await caseFor(['EVAL','opaque script',1,'a'],[response(503)],'upstream-unavailable');
await caseFor(['SET','a','b'],[response(500)],'upstream-unavailable');
await caseFor(['GET','a'],[response(200,{error:'secret'})],'command-rejected');
await caseFor(['SET','a','b'],[response(400,{error:'ERR DB capacity quota exceeded'})],'storage-capacity');
await caseFor(['SET','a','b'],[response(400,{error:'ERR max request size exceeded'})],'request-size');
await caseFor(['SET','a','b'],[response(400,{error:'ERR max daily request limit exceeded'})],'request-quota');
await caseFor(['SET','a','b'],[response(400,{error:'ERR unknown secret token'})],'upstream-rejected');
console.log('PASS bounded GET/MGET recovery, no write/rate-limit retry, sanitized storage classifications');
