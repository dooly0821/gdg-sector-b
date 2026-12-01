import {createScene} from '../dist/mission.js';
import {upperRoutes} from '../dist/upper-routes.js';
const intersects=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1]&&a[4]<b[5]&&a[5]>b[4];
const width=2.25,half=width/2,step=.5;
const key=(x,z)=>x+','+z;
for(const level of ['normal','hard']){
 const [base]=createScene(level,1),[old]=createScene(level,2),routes=upperRoutes(old.blocks);
 // The old stair geometry (including posts) remains; deck rails are rebuilt.
 const stairs=old.blocks.slice(base.blocks.length).filter(b=>b[8]?.id||b[6]==='rail'&&b[2]-b[0]<.10&&b[3]-b[1]<.10);
 for(const r of routes){
  const {deck,top:y}=r,axis=r.axis===0?0:1,other=1-axis;
  const others=routes.filter(t=>t.id!==r.id).map(t=>[...t.deck,t.top-.2,t.top]);
  // Reserve the full swept headroom of every stair, not just its solid treads.
  const headroom=stairs.filter(b=>b[8]?.id).map(b=>[b[0]-.38,b[1]-.38,b[2]+.38,b[3]+.38,b[5],b[5]+2.05]);
  const obstacles=[...base.blocks,...stairs,...others,...headroom].filter(b=>b[4]<y+2.05&&b[5]>y-.2);
  const bounds=r.zone==='B'?[-13.5,-20,13,20]:r.zone==='D-03'?[-41,23,-16.5,52]:r.zone==='D-02'?[-13.5,23,13,52]:r.zone==='E-01'?[-41,79,-16.5,100]:[-13.5,79,13,100];
  const clear=(x,z)=>x-half>=bounds[0]&&x+half<=bounds[2]&&z-half>=bounds[1]&&z+half<=bounds[3]&&!obstacles.some(b=>intersects([x-half,z-half,x+half,z+half,y-.2,y+2.05],b));
  const available=new Set();for(let x=Math.ceil(bounds[0]*2)/2;x<=bounds[2];x+=step)for(let z=Math.ceil(bounds[1]*2)/2;z<=bounds[3];z+=step)if(clear(x,z))available.add(key(x,z));
  const seeds=[0,1].map(i=>{const p=[0,0];p[axis]=Math.round((deck[axis+(i?2:0)]+(i?-.5:.5))*2)/2;p[other]=Math.round((deck[other]+deck[other+2])*1)/2;return p;});
  const paths=[];
  for(const [i,start] of seeds.entries()){
   const seen=new Map([[key(...start),null]]),q=[start];
   for(let j=0;j<q.length;j++){const [x,z]=q[j];for(const [dx,dz] of [[step,0],[-step,0],[0,step],[0,-step]]){const p=[x+dx,z+dz],k=key(...p);if(seen.has(k)||!available.has(k))continue;seen.set(k,[x,z]);q.push(p);}}
   const end=seeds[1-i],k=key(...end);
   const pathTo=p=>{const out=[p];let prev=seen.get(key(...p));while(prev){out.push(prev);prev=seen.get(key(...prev));}out.reverse();return out.filter((p,i)=>i===0||i===out.length-1||(out[i-1][0]!==out[i+1][0]&&out[i-1][1]!==out[i+1][1]));};
   const outside=p=>p[0]<deck[0]-1||p[0]>deck[2]+1||p[1]<deck[1]-1||p[1]>deck[3]+1;
   const best=q.filter(outside).sort((a,b)=>Math.hypot(b[0]-start[0],b[1]-start[1])-Math.hypot(a[0]-start[0],a[1]-start[1])).slice(0,1);
   paths.push({start,reachable:q.length,best:best.map(pathTo),other:seen.has(k)?pathTo(end):null});
  }
  console.log('ROUTE_SURVEY '+JSON.stringify({level,id:r.id,y,paths}));
 }
}
