// Only instruments an isolated #61 checkout for a comparable resource trial.
import {readFileSync,writeFileSync} from 'node:fs';
const mutate=(file,f)=>writeFileSync(file,f(readFileSync(file,'utf8')));
const edgeText='const edges=[0,1,2,3,4,5,6,7,8,9,10,12,14,16,18,20,25,30,35,40,45,50,55,60,65,70,75,80,85,90,95,100,105,110,115,120,125,130,135,140,150,160,175,180,200,220,250,300,350,400,500,650,750,1000,1500,2000,3000,5000]';
mutate('dist/qa-net-metrics.js',s=>s.replace(/const edges=\[[^\]]+\]/,edgeText));
mutate('server/index.mjs',s=>s.replace("const bossQa=serverQa?",`if(serverQa&&process.send)process.on('message',m=>{
 if(m!=='gdg-qa-resource')return;
 const r=process.resourceUsage(),m0=process.memoryUsage();
 process.send({type:'gdg-qa-resource',userCpuUs:r.userCPUTime,systemCpuUs:r.systemCPUTime,peakRssKiB:r.maxRSS,rssBytes:m0.rss,heapUsedBytes:m0.heapUsed});
});
const bossQa=serverQa?`));
mutate('scripts/check-qa-net-metrics.mjs',s=>s
 .replace('try{\n let ok=false;',`async function resource(){const wait=once(child,'message');child.send('gdg-qa-resource');const [reply]=await wait;assert.equal(reply.type,'gdg-qa-resource');return reply;}
try{
 let ok=false;`)
 .replace('await reset();measured=true;','await reset();const beforeResource=await resource();measured=true;')
 .replace("  const server=await(await fetch(base+'/__gdg_qa_metrics')).json(),snap=client.snapshot();",`  const afterResource=await resource(),steadyMs=performance.now()-steady;
  const userCpuMs=(afterResource.userCpuUs-beforeResource.userCpuUs)/1000,systemCpuMs=(afterResource.systemCpuUs-beforeResource.systemCpuUs)/1000;
  console.log(JSON.stringify({type:'server_resource_window',steadyMs:Math.round(steadyMs),userCpuMs:Math.round(userCpuMs),systemCpuMs:Math.round(systemCpuMs),meanCorePercent:Math.round((userCpuMs+systemCpuMs)/steadyMs*10000)/100,rssStartMiB:Math.round(beforeResource.rssBytes/1048576),rssEndMiB:Math.round(afterResource.rssBytes/1048576),processPeakRssMiB:Math.round(afterResource.peakRssKiB/1024),heapStartMiB:Math.round(beforeResource.heapUsedBytes/1048576),heapEndMiB:Math.round(afterResource.heapUsedBytes/1048576)}));
  const server=await(await fetch(base+'/__gdg_qa_metrics')).json(),snap=client.snapshot();`));
