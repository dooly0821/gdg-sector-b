import {storageIssueField} from '../server/redis-rest.js';
import {roomRequest} from '../server/room-service.js';
import {recoveryConfigured,recoveryRequest} from '../server/emergency-room.js';
export default async function handler(req,res){
 const serverReceived=Date.now();
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
 if(recoveryConfigured()){try{
  if(!['GET','POST'].includes(req.method))return res.status(405).json({error:'POST 요청만 허용합니다.'});
  let body;if(req.method==='POST'){const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body??{});if(raw.length>12000)return res.status(413).json({error:'요청이 너무 큽니다.'});try{body=JSON.parse(raw);}catch{return res.status(400).json({error:'잘못된 요청입니다.'});}}
  const bridgeStarted=performance.now();
  const {status,value}=await recoveryRequest(req.method,body);
  res.setHeader('Server-Timing',`bridge;dur=${(performance.now()-bridgeStarted).toFixed(1)}`);
  return res.status(status).json(value);
 }catch(e){return res.status(e.status||503).json({online:false,storage:'durable-object',error:e.status?e.message:'복구 서버 연결 오류',maxPlayers:4});}}
 if(req.method==='GET'){try{const state=await roomRequest({op:'health'});res.status(state.online?200:503).json(state);}catch{res.status(503).json({online:false,maxPlayers:4});}return;}
 if(req.method!=='POST'){res.status(405).json({error:'POST 요청만 허용합니다.'});return;}
 try{
  const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body??{});
  if(raw.length>12000){res.status(413).json({error:'요청이 너무 큽니다.'});return;}
  const result=await roomRequest(JSON.parse(raw));if(result.snapshot){result.snapshot.serverReceived=serverReceived;result.snapshot.serverSent=Date.now();}res.status(200).json(result);
 }catch(e){res.status(e.status||500).json({error:e.status?e.message:'협동 서버 오류입니다.',...storageIssueField(e)});}
}
