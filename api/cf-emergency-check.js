import {recoveryRequest,recoveryConfigured} from '../server/emergency-room.js';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pct=(a,p)=>a.sort((x,y)=>x-y)[Math.max(0,Math.ceil(a.length*p)-1)]??null;
async function group(n){
 const tokens=[],rtts=[],out={players:n,syncs:0,leaves:0,authDenied:false,issue:null};let room;
 const call=async(i,op,extra={},expected=200)=>{const start=performance.now(),r=await recoveryRequest('POST',{op,room,token:tokens[i],layoutRevision:4,...extra});if(r.status!==expected)throw Error(op+' expected '+expected+' got '+r.status);if(op==='sync'&&expected===200){rtts.push(performance.now()-start);out.syncs++;}return r.value;};
 try{
  const first=await call(0,'create',{nickname:'QAHost'});room=first.snapshot.room;tokens.push(first.token);
  for(let i=1;i<n;i++)tokens.push((await call(i,'join',{nickname:'QAPeer'+i})).token);
  await call(0,'sectorSelect',{},403);out.authDenied=true;
  await call(0,'start',{level:'normal'});for(let i=0;i<n;i++)await call(i,'ready');
  for(let tick=1;tick<=16;tick++){
   const t=performance.now();
   const rs=await Promise.all(tokens.map((_,i)=>call(i,'sync',{inputSeq:tick,input:{keys:i===0?['KeyW']:[],yaw:0,pitch:0}})));
   for(const r of rs){if(r.snapshot.phase!=='playing'||r.snapshot.players.length!==n||!r.snapshot.recoveryMode||r.snapshot.players.some(p=>p.token))throw Error('snapshot mismatch');}
   await wait(Math.max(0,180-(performance.now()-t)));
  }
  await call(0,'sync',{token:'0'.repeat(48)},401);
 }catch(e){out.issue=e.message;}finally{for(let i=tokens.length-1;i>=0;i--)try{if((await call(i,'leave')).left)out.leaves++;}catch(e){out.issue??=e.message;}}
 out.rtt={p50:pct(rtts,.5),p95:pct(rtts,.95),max:pct(rtts,1)};return out;
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'||process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='cloudflare-multiplayer'||!recoveryConfigured())return res.status(404).json({error:'disabled'});
 try{
  const h=await recoveryRequest('GET');if(h.status!==200||!h.value.online)return res.status(503).json({error:'not ready',status:h.status});
  const groups=[];for(const n of [2,4])groups.push(await group(n));
  return res.status(200).json({health:h.value,groups});
 }catch(e){return res.status(503).json({error:'probe failed'});}
}
