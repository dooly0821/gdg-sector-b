import {createScene} from '../dist/mission.js';
import {upperRoutes} from '../dist/upper-routes.js';
const hit=(a,b)=>a[0]<b[2]-1e-6&&a[2]>b[0]+1e-6&&a[1]<b[3]-1e-6&&a[3]>b[1]+1e-6;
const half=1.125,step=.5,key=(x,z)=>x+','+z;
function outside(a,b){const x0=Math.max(a[0],b[0]),z0=Math.max(a[1],b[1]),x1=Math.min(a[2],b[2]),z1=Math.min(a[3],b[3]);if(x0>=x1||z0>=z1)return [a];return [[a[0],a[1],x0,a[3]],[x1,a[1],a[2],a[3]],[x0,a[1],x1,z0],[x0,z1,x1,a[3]]].filter(r=>r[2]>r[0]+1e-6&&r[3]>r[1]+1e-6);}
for(const level of ['normal','hard']){
 const [base]=createScene(level,1),[old]=createScene(level,2),routes=upperRoutes(old.blocks);
 for(const r of routes){
  const {deck,top:y}=r;
  const staticObstacles=base.blocks.concat(old.blocks.slice(base.blocks.length).filter(b=>b[8]?.id||b[6]==='rail'&&b[2]-b[0]<.10&&b[3]-b[1]<.10)).filter(b=>b[4]<y+2.05&&b[5]>y-.2);
  const otherDecks=routes.filter(t=>t.id!==r.id&&t.top-.2<y+2.05&&t.top>y-.2).map(t=>t.deck);
  const swept=[];
  for(const q of routes)for(const st of q.stairs)for(let i=0;i<=116;i++){
   const t=i/116,h=(q.base??0)+(q.top-(q.base??0))*t,x=st.bottom[0]+(st.top[0]-st.bottom[0])*t,z=st.bottom[1]+(st.top[1]-st.bottom[1])*t;
   // Stair travel needs 1.95m headroom. Existing landing is deliberately exempt.
   if(h+.025<y+1.02&&h+1.95>y-.2)swept.push([x-.39,z-.39,x+.39,z+.39]);
  }
  const bounds=r.zone==='B'?[-13.5,-20,13,20]:r.zone==='D-03'?[-41,23,-16.5,52]:r.zone==='D-02'?[-13.5,23,13,52]:r.zone==='E-01'?[-41,79,-16.5,100]:[-13.5,79,13,100];
  const clear=(x,z)=>{
   const a=[x-half,z-half,x+half,z+half];if(a[0]<bounds[0]||a[1]<bounds[1]||a[2]>bounds[2]||a[3]>bounds[3])return false;
   return outside(a,deck).every(p=>!staticObstacles.some(b=>hit(p,b))&&!otherDecks.some(b=>hit(p,b))&&!swept.some(b=>hit(p,b)));
  };
  const available=new Set();for(let x=Math.ceil(bounds[0]*2)/2;x<=bounds[2];x+=step)for(let z=Math.ceil(bounds[1]*2)/2;z<=bounds[3];z+=step)if(clear(x,z))available.add(key(x,z));
  const seed=[Math.round((deck[0]+deck[2]))/2,Math.round((deck[1]+deck[3]))/2];
  const seeds=[seed];for(const k of available){const p=k.split(',').map(Number);if(p[0]>=deck[0]+.4&&p[0]<=deck[2]-.4&&p[1]>=deck[1]+.4&&p[1]<=deck[3]-.4)seeds.push(p);}
  const seen=new Map(),q=[];for(const p of seeds){if(available.has(key(...p))&&!seen.has(key(...p))){seen.set(key(...p),null);q.push(p);}}
  for(let j=0;j<q.length;j++){const [x,z]=q[j];for(const [dx,dz] of [[step,0],[-step,0],[0,step],[0,-step]]){const p=[x+dx,z+dz],k=key(...p);if(seen.has(k)||!available.has(k))continue;seen.set(k,[x,z]);q.push(p);}}
  const pathTo=p=>{const out=[p];let prev=seen.get(key(...p));while(prev){out.push(prev);prev=seen.get(key(...prev));}out.reverse();return out.filter((p,i)=>i===0||i===out.length-1||(out[i-1][0]!==out[i+1][0]&&out[i-1][1]!==out[i+1][1]));};
  const far=q.filter(p=>p[0]<deck[0]-3||p[0]>deck[2]+3||p[1]<deck[1]-3||p[1]>deck[3]+3).sort((a,b)=>Math.hypot(b[0]-seed[0],b[1]-seed[1])-Math.hypot(a[0]-seed[0],a[1]-seed[1]));
  const best=[];for(const p of far){if(best.some(a=>Math.hypot(a[0]-p[0],a[1]-p[1])<12))continue;best.push(p);if(best.length===3)break;}
  console.log('SAFE_ROUTE '+JSON.stringify({level,id:r.id,seeds:seeds.length,reachable:q.length,paths:best.map(pathTo)}));
 }
}
