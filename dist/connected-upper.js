// Revision 3 only. Surveyed centre-lines, 2.25m wide elevated routes.
// Rectangular union keeps the deck seamless, with guardrails only on the perimeter.
export const CONNECTED_PATHS={
 "B-upper": [
  [
   [
    4,
    -12.5
   ],
   [
    5.5,
    -12.5
   ],
   [
    5.5,
    -8.5
   ],
   [
    5,
    -8.5
   ],
   [
    5,
    -5.5
   ],
   [
    2,
    -5.5
   ],
   [
    2,
    4
   ],
   [
    0.5,
    4
   ],
   [
    0.5,
    5.5
   ],
   [
    -8.5,
    5.5
   ],
   [
    -8.5,
    10.5
   ],
   [
    -12,
    10.5
   ],
   [
    -12,
    18.5
   ]
  ],
  [
   [
    4,
    -12.5
   ],
   [
    9.5,
    -12.5
   ],
   [
    9.5,
    8.5
   ],
   [
    10,
    8.5
   ],
   [
    10,
    16.5
   ],
   [
    11.5,
    16.5
   ],
   [
    11.5,
    18.5
   ]
  ],
  [
   [
    4,
    -12.5
   ],
   [
    5.5,
    -12.5
   ],
   [
    5.5,
    -8.5
   ],
   [
    5,
    -8.5
   ],
   [
    5,
    -5.5
   ],
   [
    2,
    -5.5
   ],
   [
    2,
    4
   ],
   [
    0.5,
    4
   ],
   [
    0.5,
    5.5
   ],
   [
    -0.5,
    5.5
   ],
   [
    -0.5,
    15
   ]
  ]
 ],
 "D-02-upper": [
  [
   [
    -4.5,
    33.5
   ],
   [
    9.5,
    33.5
   ],
   [
    9.5,
    28.5
   ],
   [
    11.5,
    28.5
   ],
   [
    11.5,
    25.5
   ]
  ],
  [
   [
    -4.5,
    46.5
   ],
   [
    1.5,
    46.5
   ],
   [
    1.5,
    48
   ],
   [
    9.5,
    48
   ],
   [
    9.5,
    49.5
   ],
   [
    11.5,
    49.5
   ],
   [
    11.5,
    50.5
   ]
  ],
  [
   [
    -4.5,
    39
   ],
   [
    11.5,
    39
   ],
   [
    11.5,
    37.5
   ]
  ]
 ],
 "D-02-third": [
  [
   [
    3.5,
    36.5
   ],
   [
    3.5,
    34.5
   ],
   [
    -5.5,
    34.5
   ],
   [
    -5.5,
    26
   ],
   [
    -12,
    26
   ],
   [
    -12,
    25.5
   ]
  ],
  [
   [
    2.5,
    41
   ],
   [
    -5.5,
    41
   ],
   [
    -5.5,
    46
   ],
   [
    -9.5,
    46
   ],
   [
    -9.5,
    49.5
   ],
   [
    -12,
    49.5
   ],
   [
    -12,
    50.5
   ]
  ],
  [
   [
    3.5,
    36.5
   ],
   [
    9.5,
    36.5
   ],
   [
    9.5,
    24.5
   ]
  ]
 ],
 "D-03-upper": [
  [
   [
    -26.5,
    50.5
   ],
   [
    -18,
    50.5
   ],
   [
    -18,
    24.5
   ]
  ],
  [
   [
    -31.5,
    50
   ],
   [
    -31.5,
    42
   ],
   [
    -38.5,
    42
   ],
   [
    -38.5,
    24.5
   ]
  ]
 ],
 "E-01-upper": [
  [
   [
    -30,
    93.5
   ],
   [
    -30,
    95
   ],
   [
    -18,
    95
   ],
   [
    -18,
    98.5
   ]
  ],
  [
   [
    -29.5,
    80.5
   ],
   [
    -18,
    80.5
   ]
  ],
  [
   [
    -30.5,
    93.5
   ],
   [
    -39.5,
    93.5
   ],
   [
    -39.5,
    95
   ]
  ]
 ],
 "E-02-upper": [
  [
   [
    -1.5,
    93.5
   ],
   [
    -1.5,
    95
   ],
   [
    11.5,
    95
   ],
   [
    11.5,
    98.5
   ]
  ],
  [
   [
    -2,
    93.5
   ],
   [
    -12,
    93.5
   ],
   [
    -12,
    98.5
   ]
  ],
  [
   [
    -1,
    80.5
   ],
   [
    11.5,
    80.5
   ]
  ]
 ]
};
const eps=1e-6,W=2.25;
export const routeDecks=r=>r.decks??[r.deck];
export function pathRects(paths){return paths.flatMap(path=>path.slice(1).map((b,i)=>{const a=path[i];return [Math.min(a[0],b[0])-W/2,Math.min(a[1],b[1])-W/2,Math.max(a[0],b[0])+W/2,Math.max(a[1],b[1])+W/2];}));}
const within=(r,x,z,pad=0)=>x>=r[0]+pad-eps&&x<=r[2]-pad+eps&&z>=r[1]+pad-eps&&z<=r[3]-pad+eps;
export function onDeck(r,x,z,pad=0){return routeDecks(r).some(b=>within(b,x,z,pad));}
const sorted=a=>[...new Set(a)].sort((a,b)=>a-b);
export function deckPieces(rects,exclude=null){
 const xs=sorted(rects.flatMap(r=>[r[0],r[2]]).concat(exclude?[exclude[0],exclude[2]]:[])),zs=sorted(rects.flatMap(r=>[r[1],r[3]]).concat(exclude?[exclude[1],exclude[3]]:[])),out=[];
 for(let i=0;i<xs.length-1;i++){let start=null;for(let j=0;j<zs.length-1;j++){const x=(xs[i]+xs[i+1])/2,z=(zs[j]+zs[j+1])/2,yes=rects.some(r=>within(r,x,z))&&!(exclude&&within(exclude,x,z));if(yes&&start===null)start=zs[j];if(start!==null&&(!yes||j===zs.length-2)){const end=yes?zs[j+1]:zs[j];const prior=out.find(r=>Math.abs(r[2]-xs[i])<eps&&r[1]===start&&r[3]===end);if(prior)prior[2]=xs[i+1];else out.push([xs[i],start,xs[i+1],end]);start=null;}}}
 return out;
}
export function deckEdges(rects){
 const xs=sorted(rects.flatMap(r=>[r[0],r[2]])),zs=sorted(rects.flatMap(r=>[r[1],r[3]])),out=[];
 const inside=(x,z)=>rects.some(r=>within(r,x,z));
 for(const [axis,lines,spans] of [[0,zs,xs],[1,xs,zs]])for(const line of lines){
  let start=null;const point=v=>axis===0?[v,line]:[line,v];
  for(let i=0;i<spans.length-1;i++){const p=point((spans[i]+spans[i+1])/2),l=p.slice(),r=p.slice();l[1-axis]-=.0001;r[1-axis]+=.0001;const yes=inside(...l)!==inside(...r);if(yes&&start===null)start=spans[i];if(start!==null&&(!yes||i===spans.length-2)){out.push([point(start),point(yes?spans[i+1]:spans[i])]);start=null;}}
 }
 return out;
}
export function connectRoutes(routes){
 for(const r of routes){const paths=CONNECTED_PATHS[r.id];if(!paths)continue;r.paths=paths;r.decks=[r.deck,...pathRects(paths)];}
 return routes;
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function deckGoal(r,x,z){let best=null,d=Infinity;for(const b of routeDecks(r)){const p=[clamp(x,b[0]+.43,b[2]-.43),clamp(z,b[1]+.43,b[3]-.43)],n=Math.hypot(x-p[0],z-p[1]);if(n<d){d=n;best=p;}}return best;}
// Every portal lies in the overlapping rectangles, with body clearance.
// The graph is small and static; path selection needs no grid A* on the deck.
const graphCache=new WeakMap();
function graph(r){
 if(graphCache.has(r))return graphCache.get(r);
 const rects=routeDecks(r).map(b=>[b[0]+.43,b[1]+.43,b[2]-.43,b[3]-.43]),adj=rects.map(()=>[]);
 for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){const a=rects[i],b=rects[j],x0=Math.max(a[0],b[0]),x1=Math.min(a[2],b[2]),z0=Math.max(a[1],b[1]),z1=Math.min(a[3],b[3]);if(x1-x0<.04||z1-z0<.04)continue;const p=[(x0+x1)/2,(z0+z1)/2];adj[i].push({to:j,p});adj[j].push({to:i,p});}
 const g={rects,adj};graphCache.set(r,g);return g;
}
export function deckPath(r,from,to){
 const {rects,adj}=graph(r),start=rects.map((b,i)=>within(b,...from)?i:-1).filter(i=>i>=0),end=new Set(rects.map((b,i)=>within(b,...to)?i:-1).filter(i=>i>=0));
 if(!start.length){const p=deckGoal(r,...from);return p?[p]:null;}
 if(!end.size){to=deckGoal(r,...to);for(let i=0;i<rects.length;i++)if(within(rects[i],...to,.0))end.add(i);}
 if(!end.size)return null;if(start.some(i=>end.has(i)))return [to];
 // Weighted search minimises centreline distance while preserving continuous support.
 const q=start.map(i=>({i,cost:0,p:from,path:[]})),best=new Map(start.map(i=>[i,0]));
 while(q.length){q.sort((a,b)=>b.cost-a.cost);const n=q.pop();if(n.cost>best.get(n.i)+eps)continue;if(end.has(n.i))return [...n.path,to];for(const e of adj[n.i]){const cost=n.cost+Math.hypot(n.p[0]-e.p[0],n.p[1]-e.p[1]);if(cost>= (best.get(e.to)??Infinity)-eps)continue;best.set(e.to,cost);q.push({i:e.to,cost,p:e.p,path:[...n.path,e.p]});}}
 return null;
}
