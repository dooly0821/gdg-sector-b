import {profileRequest} from '../server/profile.js';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
 if(req.method!=='POST')return res.status(405).json({error:'POST 요청만 허용합니다.'});
 try{
 let body;try{body=typeof req.body==='string'?JSON.parse(req.body):req.body;}catch{return res.status(400).json({error:'잘못된 요청입니다.'});}
 if(JSON.stringify(body??{}).length>1024)return res.status(413).json({error:'요청이 너무 큽니다.'});
 const url=process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL,token=process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN;
 if(!url||!token)return res.status(503).json({error:'프로필 저장소 연결이 필요합니다.'});
 const redis=async cmd=>{const response=await fetch(url.replace(/\/$/,''),{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(cmd),signal:AbortSignal.timeout(3000)});const data=await response.json();if(!response.ok||data.error)throw Error('profile storage');return data.result;};
 const prefix=process.env.VERCEL_ENV==='production'?'gdg:progress:v1:':'gdg:preview:progress:v1:';
 return res.status(200).json(await profileRequest(body,{redis,prefix}));
 }catch(e){return res.status(e.status||503).json({error:e.status?e.message:'클리어 기록 저장소에 연결할 수 없습니다.'});}
}
