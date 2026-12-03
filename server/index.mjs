import {serverQa} from './qa-net-metrics.js';
import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {roomRequest} from './room-service.js';
const root=fileURLToPath(new URL('../dist/',import.meta.url)),port=Number(process.env.PORT)||8080;
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
if(serverQa){for(const key of ['UPSTASH_REDIS_REST_URL','KV_REST_API_URL'])if(process.env[key]&&!['localhost','127.0.0.1','[::1]'].includes(new URL(process.env[key]).hostname))throw Error('GDG QA requires a loopback-only Redis endpoint');}
if(serverQa&&process.send)process.on('message',v=>{if(v==='gdg-qa-reset'){serverQa.reset();process.send('gdg-qa-reset');}});
const bossQa=serverQa?(await import('../api/sector-x-room.js')).default:null;
const json=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  if(serverQa&&url.pathname==='/__gdg_qa_metrics'&&req.method==='GET'){json(res,200,serverQa.snapshot());return;}
  const boss=bossQa&&url.pathname==='/api/sector-x-room';
  if(url.pathname==='/api/room'||boss){
   if(req.method!=='POST'){json(res,405,{error:'POST only'});return;}
   let size=0,parts=[];for await(const chunk of req){size+=chunk.length;if(size>12000){json(res,413,{error:'요청이 너무 큽니다.'});return;}parts.push(chunk);}
   const raw=Buffer.concat(parts).toString('utf8');
   if(boss){req.body=raw;let status=200;await bossQa(req,{setHeader:(...args)=>res.setHeader(...args),status(n){status=n;return this;},json(body){json(res,status,body);}});return;}
   const data=JSON.parse(raw);json(res,200,await roomRequest(data,{allowMemory:true}));return;
  }
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
  const path=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
  if(!path.startsWith(resolve(root)+sep)){res.writeHead(403).end();return;}
  const info=await stat(path);if(!info.isFile()){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream','Content-Length':info.size,'Cache-Control':extname(path)==='.html'?'no-cache':'public, max-age=60'});
  if(req.method==='HEAD'){res.end();return;}res.end(await readFile(path));
 }catch(e){if(!res.headersSent)json(res,e.status||(['ENOENT','ENOTDIR'].includes(e.code)?404:500),{error:e.status?e.message:'요청을 처리하지 못했습니다.'});else res.end();}
});
server.listen(port,serverQa?'127.0.0.1':'0.0.0.0',()=>console.log('GDG cooperative server listening on port '+port));
