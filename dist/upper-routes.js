import {connectRoutes,routeDecks,onDeck,deckPieces,deckEdges} from './connected-upper.js';
import {expandedLayout,EXTENSION_STAIRS} from './map-layout.js';
import {UPPER_PLAN_NORMAL,UPPER_PLAN_HARD} from './upper-plan.js';
import {RUN_LANES} from './layout.js';
import {lockersFor} from './lockers.js';
import {docksFor} from './dispatch-bays.js';
// Deterministic, collision-surveyed elevated service routes; no per-frame layout work.
const H=3.2,RUN=5.8,W=2.35,SW=1.65,N=20;
const areas=[['B',-14,-21,14,21],['C-01',-42,-8,-16,20],['D-02',-14,23,14,53],['D-03',-42,22,-16,53],['C-02',-42,55,-16,77],['D-04',-14,55,14,77],['E-01',-42,79,-16,101],['E-02',-14,79,14,101]];
const intersect=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1]&&a[4]<b[5]&&a[5]>b[4];
const range=(a,b,p=0)=>[Math.min(a[0],b[0])-p,Math.min(a[1],b[1])-p,Math.max(a[0],b[0])+p,Math.max(a[1],b[1])+p];
const rect=(p,q,width,y0,y1)=>[Math.min(p[0],q[0])-(p[0]===q[0]?width/2:0),Math.min(p[1],q[1])-(p[1]===q[1]?width/2:0),Math.max(p[0],q[0])+(p[0]===q[0]?width/2:0),Math.max(p[1],q[1])+(p[1]===q[1]?width/2:0),y0,y1];
const pad=(b,p)=>[b[0]-p,b[1]-p,b[2]+p,b[3]+p,b[4],b[5]];
const inside=(b,a)=>b[0]>=a[1]&&b[1]>=a[2]&&b[2]<=a[3]&&b[3]<=a[4];
const near=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export function upperRoutes(blocks){return blocks.filter(b=>b[6]==='upper-deck'&&b[9]).map(b=>b[9]);}
export function upperAt(routes,s){return routes.find(r=>s.y>=r.top-.35&&s.y<=r.top+.35&&onDeck(r,s.x,s.z,r.decks?0:.12))??null;}
export function buildUpperNetwork(w,level,cargo,survey=false,connected=false){
 const original=w.blocks.slice(),wide=expandedLayout(level);
 const protectedSpace=[...(wide?EXTENSION_STAIRS.map(([x,z])=>[x-1.65,z-3.9,x+1.65,z+3.1,0,3.45]):[]),...cargo.map(([x,y,z])=>[x-.67,z-.67,x+.67,z+.67,Math.max(0,y-.1),y+1.55]),...lockersFor(level).map(({x,z})=>[x-.95,z-2.0,x+.95,z+.6,0,2.2]),...docksFor(level).map(([x,y,z])=>[x-2,z-2,x+2,z+2,0,2.5]),[-1,12,4,17,0,2.3],[11,-20,14.9,15.2,0,4.8],[-19,62.8,-11,69.2,0,2.1],[-13,68.5,-9,73,0,2.1]];
 const lanes=RUN_LANES.map(({a,b})=>[...range(a,b,.75),0,2.1]);
 const steel=w.mat('upper-steel','#465361','metal'),deckMat=w.mat('upper-deck','#626a70','metal'),trim=w.mat('upper-edge','#ad8541','paint');
 const box=(b,m,kind,meta=null,route=null)=>{w.box((b[0]+b[2])/2,(b[4]+b[5])/2,(b[1]+b[3])/2,b[2]-b[0],b[5]-b[4],b[3]-b[1],m);if(kind)w.block(...b,kind,null,meta,route);};
 function rail(p,q,y){const b=rect(p,q,.08,y,y+1.02);w.block(...b,'rail');for(const h of [.52,1.02])w.beam([p[0],y+h,p[1]],[q[0],y+h,q[1]],.055,.055,trim);const n=Math.max(1,Math.ceil(near(p,q)/2));for(let i=0;i<=n;i++){const t=i/n;w.box(p[0]+(q[0]-p[0])*t,y+.51,p[1]+(q[1]-p[1])*t,.065,1.02,.065,steel);}}
 function buildRoute(r,extraOpenings=[]){
  const {deck,stairs,axis,top:H}=r,base=r.base??0;box([...deck,H-.20,H],deckMat,'upper-deck',null,r);
  if(r.decks)for(const b of deckPieces(r.decks,deck))box([...b,H-.20,H],deckMat,'upper-link');
  const xy=(u,v)=>axis===0?[u,v]:[v,u],u0=deck[axis===0?0:1],u1=deck[axis===0?2:3],v0=deck[axis===0?1:0],v1=deck[axis===0?3:2];
  // Open exactly the rail section where a stair touches the platform.
  for(const [p,q] of (r.decks?deckEdges(r.decks):[[[deck[0],deck[1]],[deck[2],deck[1]]],[[deck[0],deck[3]],[deck[2],deck[3]]],[[deck[0],deck[1]],[deck[0],deck[3]]],[[deck[2],deck[1]],[deck[2],deck[3]]]])){
   const k=p[0]===q[0]?1:0,j=1-k,point=v=>p.map((a,i)=>i===k?v:a);let start=p[k];
   const holes=[...stairs.map(s=>s.top),...extraOpenings].filter(s=>Math.abs(s[j]-p[j])<.01&&s[k]>=p[k]&&s[k]<=q[k]).map(s=>s[k]).sort((a,b)=>a-b);
   for(const h of holes){if(h-SW/2>start+.02)rail(point(start),point(h-SW/2),H);start=Math.max(start,h+SW/2);}
   if(q[k]>start+.02)rail(point(start),q,H);
  }
  for(const [i,s] of stairs.entries()){
   const id='upper:'+r.id+':'+i,coord=s.axis===0?0:1;
   const low=s.bottom[coord],high=s.top[coord],meta={id,axis:s.axis,low:low-(high-low)*.035,high:high-(high-low)*.035,top:H,base};
   for(let j=0;j<N;j++){const t0=j/N,t1=(j+1)/N,a=s.bottom.map((x,k)=>x+(s.top[k]-x)*t0),b=s.bottom.map((x,k)=>x+(s.top[k]-x)*t1),y=base+(H-base)*t1;
    const block=rect(a,b,SW,base,y);w.block(...block,'climb',null,meta);box([...block.slice(0,4),y-.09,y],deckMat);const edge=rect(a,a.map((x,k)=>x+(b[k]-x)*.16),SW,y,y+.012);box(edge,trim);
   }
   for(const d of [-1,1]){
    const off=p=>p.map((x,k)=>x+(k===coord?0:d*(SW/2+.06))),a=off(s.bottom),b=off(s.top);
    w.beam([a[0],base+.05,a[1]],[b[0],H-.12,b[1]],.13,.17,steel);
    for(const h of [.52,1.02])w.beam([a[0],base+h,a[1]],[b[0],H+h,b[1]],.055,.055,trim);
    // A sloped stair rail would require axis-dependent collision metadata; retain
    // individual small posts with exact height rather than a false full-height wall.
    for(let j=0;j<=4;j++){const t=j/4,p=a.map((x,k)=>x+(b[k]-x)*t),y=base+(H-base)*t;w.box(p[0],y+.51,p[1],.065,1.02,.065,steel);w.block(p[0]-.045,p[1]-.045,p[0]+.045,p[1]+.045,y,y+1.02,'rail');}
   }
  }
  // Suspended supports, no new ground-level columns or lights.
  for(const u of [u0+.35,(u0+u1)/2,u1-.35])for(const v of [v0+.1,v1-.1]){const p=xy(u,v);w.box(p[0],(H+10.4)/2,p[1],.06,10.4-H,.06,steel);}
 }
 function thirdFor(r,area,local){
  if(r.len<12||!['D-02','D-03','E-01','E-02'].includes(r.zone))return null;
  const {axis,deck}=r,k=axis,j=1-k,xy=(u,v)=>axis===0?[u,v]:[v,u],u0=deck[k],u1=deck[k+2],top=2*H;
  const clear=b=>!local.some(o=>intersect(b,o));
  for(const dir of [-1,1]){
   const edge=deck[j+(dir>0?2:0)],v=edge+dir*(RUN+W/2),lo=u0+2.65,hi=u1-2.65;
   const upper=rect(xy(lo,v),xy(hi,v),W,top-.2,top+2.05);
   if(!inside(pad(upper,.2),area)||!clear(pad(upper,.12)))continue;
   const stairs=[lo+1.2,hi-1.2].map(u=>({bottom:xy(u,edge),entry:xy(u,edge-dir*.95),top:xy(u,edge+dir*RUN),dir:-dir,axis:axis===0?2:0}));
   if(stairs.some(s=>r.stairs.some(t=>near(s.bottom,t.top)<2.3)))continue;
   if(!stairs.every(s=>{for(let n=0;n<N;n++){const t=n/N,u=(n+1)/N,a=s.bottom.map((x,k)=>x+(s.top[k]-x)*t),b=s.bottom.map((x,k)=>x+(s.top[k]-x)*u);if(!clear(pad(rect(a,b,SW+.18,H,H+(top-H)*u+2.05),.08)))return false;}return inside(pad(rect(s.bottom,s.top,SW+.2,H,top+2.05),.1),area);}))continue;
   return {id:r.zone+'-third',zone:r.zone,base:H,top,parent:r.id,axis,deck:upper.slice(0,4),stairs,len:hi-lo};
  }
  return null;
 }
 // Layout revision 2 is immutable for rooms already in progress. Use the exact
 // collision-surveyed plans on both client and server; do not repeat the
 // expensive placement search in a cold serverless request.
 if(!survey){const routes=structuredClone(wide?UPPER_PLAN_HARD:UPPER_PLAN_NORMAL);if(connected)connectRoutes(routes);for(const r of routes){const child=routes.find(t=>t.parent===r.id);buildRoute(r,child?.stairs.map(s=>s.bottom)??[]);}return;}
 for(const area of areas.slice(0,wide?8:6)){
  const local=[...original,...protectedSpace,...w.blocks.filter(b=>b[6]==='upper-deck'||b[8]?.id?.startsWith('upper:'))].filter(b=>b[0]<area[3]+1&&b[2]>area[1]-1&&b[1]<area[4]+1&&b[3]>area[2]-1);
  const clear=b=>!local.some(o=>intersect(b,o));
  const lanesClear=b=>!lanes.some(o=>intersect(b,o));
  let best=null;
  // A long deck with stairs perpendicular at both ends: two independent ground exits.
  for(const len of [14,12,10,8,6,5]){
   if(best)break;
   for(const axis of [0,1]){
    if(best)break;
    const xy=(u,v)=>axis===0?[u,v]:[v,u];
    const minU=area[axis===0?1:2],maxU=area[axis===0?3:4],minV=area[axis===0?2:1],maxV=area[axis===0?4:3];
    for(let u=Math.ceil(minU+1);u+len<=maxU-1&&!best;u+=.5){
     for(let v=Math.ceil(minV+W/2+.4);v<=maxV-W/2-.4&&!best;v+=.5){
      const deck=rect(xy(u,v),xy(u+len,v),W,H-.20,H+2.05);
      if(!inside(pad(deck,.18),area)||!clear(pad(deck,.12)))continue;
      for(const dirs of [[1,1],[-1,-1],[1,-1],[-1,1],null]){
       const stairs=dirs?dirs.map((dir,i)=>{const a=u+(i?len-1.25:1.25),edge=v+dir*W/2,top=xy(a,edge),bottom=xy(a,edge+dir*RUN),entry=xy(a,edge+dir*(RUN+.85));return {top,bottom,entry,dir,axis:axis===0?2:0};}):[-1,1].map((dir,i)=>{const edge=u+(i?len:0),top=xy(edge,v),bottom=xy(edge+dir*RUN,v),entry=xy(edge+dir*(RUN+.85),v);return {top,bottom,entry,dir,axis:axis===0?0:2};});
       const valid=stairs.every(s=>{
        const footprint=pad(rect(s.top,s.entry,SW+.15,0,H+2.05),.05);
        if(!inside(footprint,area))return false;
        const entry=pad(rect(s.bottom,s.entry,SW,0,2.05),.42);if(!clear(entry))return false;
        for(let j=0;j<N;j++){const t=j/N,u=(j+1)/N,a=s.bottom.map((v,k)=>v+(s.top[k]-v)*t),b=s.bottom.map((v,k)=>v+(s.top[k]-v)*u);
         const section=pad(rect(a,b,SW+.16,0,H*u+2.05),.05);
         if(!clear(section))return false;
        }
        // Preserve surveyed sprint lanes; a single perpendicular crossing is
        // permitted only where it occupies a small fraction of that lane.
        for(const lane of lanes){if(!intersect(footprint,lane))continue;const dx=Math.min(footprint[2],lane[2])-Math.max(footprint[0],lane[0]),dz=Math.min(footprint[3],lane[3])-Math.max(footprint[1],lane[1]);if(Math.max(dx,dz)>Math.max(lane[2]-lane[0],lane[3]-lane[1])*.13)return false;}
        return true;
       });
       if(valid){best={id:area[0]+'-upper',zone:area[0],top:H,axis,deck:deck.slice(0,4),stairs,len};break;}
      }
     }
    }
   }
  }
  if(!best)continue;
  const third=thirdFor(best,area,local);buildRoute(best,third?.stairs.map(s=>s.bottom)??[]);if(third)buildRoute(third);
 }
}
