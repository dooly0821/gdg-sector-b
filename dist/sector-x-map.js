import {World,basis} from './world.js';
// Independent Sector X graybox. Coordinates deliberately clear Sector B's legacy
// hard-coded movement walls (all playable z > 24). Never loaded by Sector B.
export const X_BOUNDS=Object.freeze({west:-43,east:15,north:25,south:101,ceiling:32});
export const X_CENTER=Object.freeze([-14,0,63]), X_LEVELS=Object.freeze([0,4.5,9]);
export const X_SPAWN=Object.freeze([-14,0,95]);
export const X_GOAL=70, X_WAKE=20;
const W=1.22,D=1.2,H=2.15, DOOR_W=W-.10;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const X_LOCKERS=Object.freeze(X_LEVELS.flatMap((y,f)=>[
 ...[-39,-29,-19,-9,1,11].map(x=>({x,y,z:98})),
 ...[-39,-24,-4,11].map(x=>({x,y,z:30}))
].map((l,i)=>Object.freeze({...l,id:f*10+i+1}))));
export const X_SHELTERS=Object.freeze(X_LEVELS.flatMap(y=>[-39,11].flatMap(x=>[40,55,70,85].map(z=>Object.freeze({x,y,z})))));
export const X_BAYS=Object.freeze([{x:-39,y:0,z:35,id:1,label:'1F DELIVERY A'},{x:11,y:9,z:91,id:2,label:'3F DELIVERY B'}].map(Object.freeze));
export const X_CARGO_PICKUPS=Object.freeze([{x:-14,y:0,z:94,id:1},{x:11,y:0,z:91,id:2},{x:-39,y:9,z:35,id:3}].map(Object.freeze));
export function xDeliveryTarget(p){return X_BAYS.find(b=>Math.abs(p.y-b.y)<.65&&Math.hypot(p.x-b.x,p.z-b.z)<2.0)??null;}
const flights=[];
for(const x of [-32.8,4.8]){
 for(const [base,start,end] of [[0,36,48],[0,90,78],[4.5,51,61],[4.5,75,65]]) flights.push(Object.freeze({x,base,start,end,width:3.4,id:'x-stair-'+flights.length}));
}
export const X_FLIGHTS=Object.freeze(flights);
export function createSectorX(){
 const w=new World(),mat=(n,c,t='metal',e=0)=>w.mat('x-'+n,c,t,e);
 const slab=mat('slab','#77777a','concrete'),wall=mat('wall','#444b51','metal'),steel=mat('steel','#454a50'),deck=mat('deck','#69717a','metal'),rail=mat('rail','#ce9a39','paint'),dark=mat('dark','#272c32'),card=mat('carton','#b28b5d','carton'),blue=mat('rack','#405a77','paint'),orange=mat('rack-edge','#c6813e','paint'),light=mat('light','#fff3d4','plain',1.2),red=mat('red','#f04438','plain',1.0),safe=mat('safe','#9bcbb0','plain',.38),inner=mat('locker-inner','#262d30'),shell=mat('locker','#65746e'),wood=mat('pallet','#83654b','wood');
 // Renderer.prepare expects the existing floor texture slot.
 const atlasFloor=w.imageMat('x-floor-atlas','assets/floor-deck.webp');
 w.face(-14,32.5,63,.1,.1,atlasFloor);
 const floorTex=w.mat('x-ground','#898781','concrete');
 const solid=(x,y,z,a,b,c,m,kind='solid')=>{w.box(x,y+b/2,z,a,b,c,m);if(kind==='rack-post'||kind==='shelf')w.parts[w.parts.length-1].rack=true;w.block(x-a/2,z-c/2,x+a/2,z+c/2,y,y+b,kind);};
 const plate=(x0,x1,z0,z1,y)=>solid((x0+x1)/2,y-.24,(z0+z1)/2,x1-x0,.24,z1-z0,deck,'deck');
 solid(-14,-.24,63,58,.24,76,floorTex,'floor');
 for(const x of [-43,15])solid(x,0,63,.36,32,76,wall,'wall');
 for(const z of [25,101])solid(-14,0,z,58,32,.36,wall,'wall');
 w.box(-14,32.15,63,58,.3,76,dark);
 // High ceiling is visual only: no dynamic colliders, no moving machinery.
 for(let z=28;z<=98;z+=7){
  w.beam([-42.7,30,z],[14.7,30,z],.32,.35,steel);
  for(let x=-42;x<14;x+=7)w.beam([x,30,z],[x+3.5,32,z],.12,.12,steel);
  for(const x of [-35,-14,7])w.box(x,29.65,z,3.8,.13,.28,light);
  for(const x of [-40,12])w.box(x,16,z,.25,32,.29,steel);
 }
 // Decks form an open central atrium with continuous perimeter circulation.
 for(const y of [4.5,9]){
  plate(-42.8,-35,25.2,100.8,y);plate(7,14.8,25.2,100.8,y);
  plate(-35,7,25.2,33,y);plate(-35,7,93,100.8,y);
 }
 // Stair landings extend sideways from the deck. Gaps in inner handrails
 // are derived from the landing geometry rather than manually guessed.
 const access=new Map();
 function landing(f,y,z0,z1){
  if(y===0)return;
  const side=f.x<0?-1:1,edge=side<0?-35:7;
  plate(Math.min(edge,f.x-f.width/2),Math.max(edge,f.x+f.width/2),Math.min(z0,z1),Math.max(z0,z1),y);
  const k=y+':'+side,a=access.get(k)??[];a.push([Math.min(z0,z1)-.1,Math.max(z0,z1)+.1]);access.set(k,a);
 }
 const railSeg=(x0,z0,x1,z1,y)=>{
  const dx=x1-x0,dz=z1-z0,L=Math.hypot(dx,dz);if(L<.1)return;
  for(const h of [.49,.99])w.beam([x0,y+h,z0],[x1,y+h,z1],.065,.065,rail);
  const n=Math.ceil(L/2.6);
  for(let i=0;i<=n;i++)w.box(x0+dx*i/n,y+.50,z0+dz*i/n,.075,1,.075,rail);
  w.block(Math.min(x0,x1)-.055,Math.min(z0,z1)-.055,Math.max(x0,x1)+.055,Math.max(z0,z1)+.055,y,y+1.02,'rail');
 };
 for(const f of X_FLIGHTS){
  const {x,base,start,end,width,id}=f,top=base+4.5,dir=Math.sign(end-start),n=24,step=(end-start)/n;
  landing(f,base,start-dir*1.8,start);landing(f,top,end,end+dir*1.8);
  const meta={id,axis:1,base,top,low:start,high:end};
  for(let i=0;i<n;i++){
   const a=start+i*step,b=a+step,z=(a+b)/2,y=base+(i+1)*4.5/n;
   w.box(x,y-.085,z,width,.17,Math.abs(step)+.008,deck);
   w.block(x-width/2,Math.min(a,b),x+width/2,Math.max(a,b),y-.17,y,'stair',null,meta);
   w.box(x,y+.020,z-dir*.18,width,.012,.06,rail);
  }
  for(const side of [-1,1]){
   const xx=x+side*width/2;
   for(const h of [.5,1])w.beam([xx,base+h,start],[xx,top+h,end],.07,.07,rail);
   for(let i=0;i<=6;i++)w.box(xx,base+.5+i*.75,start+(end-start)*i/6,.07,1,.07,rail);
   const slope=dir>0?[base,base+1.02,top,top+1.02]:[top,top+1.02,base,base+1.02];
   w.block(xx-.055,Math.min(start,end),xx+.055,Math.max(start,end),base,top+1.02,'rail',slope);
  }
  // Outer landing lip only; the deck-facing side and flight opening stay clear.
  if(base>0)railSeg(x+(x<0?1:-1)*width/2,start-dir*1.8,x+(x<0?1:-1)*width/2,start,base);
  railSeg(x+(x<0?1:-1)*width/2,end,x+(x<0?1:-1)*width/2,end+dir*1.8,top);
 }
 for(const y of [4.5,9]){
  for(const side of [-1,1]){
   const x=side<0?-35:7,gaps=(access.get(y+':'+side)??[]).sort((a,b)=>a[0]-b[0]);let cursor=33;
   for(const [a,b] of gaps){if(a>cursor)railSeg(x,cursor,x,a,y);cursor=Math.max(cursor,b);}
   if(cursor<93)railSeg(x,cursor,x,93,y);
  }
  for(const z of [33,93])railSeg(-35,z,7,z,y);
 }
 // Thin fixed central platform, with a free approach on every side.
 w.cyl(-14,.035,63,8,.07,8,deck);
 for(let i=0;i<32;i++){
  const a=i*Math.PI/16,x=-14+7.78*Math.cos(a),z=63+7.78*Math.sin(a);
  w.box(x,.105,z,.55,.018,.20,i%2?rail:red,0,-a,0);
 }
 // Raise fixed overhead machinery above the 29m awakened silhouette.
 w.cyl(-14,31.05,63,4.2,.48,4.2,steel);w.cyl(-14,30.75,63,3.85,.16,3.85,red);
 for(let i=0;i<8;i++){
  const a=i*Math.PI/4,x=-14+3.7*Math.cos(a),z=63+3.7*Math.sin(a);
  w.beam([x,31.29,z],[x,32,z],.14,.14,steel);
 }
 // 30 genuinely hollow, accessible personnel lockers. No solid center.
 for(const l of X_LOCKERS){
  const {x,y,z}=l;
  solid(x,y,z+D/2-.04,W,H,.08,inner,'locker-shell');
  for(const dx of [-W/2+.04,W/2-.04])solid(x+dx,y,z,.08,H,D,shell,'locker-shell');
  solid(x,y+H-.09,z,W,.09,D,shell,'locker-shell');
  w.box(x,y+.015,z,W,.03,D,inner);
  w.box(x,y+H+.05,z-D/2,.9,.08,.10,safe);
 }
 // 24 low shelters across ALL floors, with a clear 1.18m entry and exit.
 for(const {x,y,z} of X_SHELTERS){
  for(const dx of [-1.38,1.38])for(const dz of [-.80,.80])solid(x+dx,y,z+dz,.12,2.65,.12,blue,'rack-post');
  solid(x,y+1.18,z,2.9,.13,1.72,steel,'shelf');
  solid(x,y+2.48,z,2.9,.13,1.72,steel,'shelf');
  for(const h of [1.23,2.53])w.box(x,y+h,z-.88,2.9,.09,.06,orange);
  for(const dx of [-.85,.15,.95])solid(x+dx,y+1.31,z,.68,.61,.75,card,'climb');
  w.box(x,y+.014,z-1.08,2.4,.02,.12,safe);
 }
 // Exactly two delivery bays: ground floor A and third-floor B.
 // is deliberately limited, leaving usable sprint and bunnyhop lanes.
 for(const {x,y,z,label} of X_BAYS){
  w.sign(x,y+2.15,z-1.12,3.15,.7,label,'#10292a','#e6ffe9',0);
  for(const dx of [-1.6,1.6])w.box(x+dx,y+.012,z,.09,.022,2.1,rail);
  for(const dz of [-1,1])w.box(x,y+.012,z+dz,3.2,.022,.09,rail);
  w.box(x,y+.028,z,1.8,.05,1.15,wood);
  w.box(x,y+.055,z,.8,.018,.32,safe);
  w.box(x,y+.035,z+1.16,3.2,.026,.13,safe);
  for(const dx of [-1.55,1.55])w.box(x+dx,y+.60,z-1.1,.14,1.2,.14,safe);
 }
 // Local ceiling / deck lights use the renderer's nearest-eight-light budget.
 for(const y of X_LEVELS)for(const x of [-39,11])for(const z of [34,46,58,70,82,94]){
  w.box(x,y+3.55,z,1.8,.09,.21,light);w.lamp(x,y+3.45,z);
 }
 for(const x of [-25,-3])for(const z of [38,53,73,88]){
  w.box(x,11.7,z,2.4,.12,.25,light);w.lamp(x,11.6,z);
 }
 // The open ground floor has extra low racks only as far as the side decks;
 // no center obstacles, no procedurally simulated rigid bodies.
 // SECTOR X art pass: fixed warehouse dressing, shared material atlas.
 const rust=mat('rust','#72503e','metal'),galv=mat('galvanized','#a0a29a'),rubber=mat('rubber','#292b2d','rubber'),tape=mat('tape','#bda56b','paint'),wrap=mat('wrapped-load','#777d83','rubber'),crateWood=mat('crate-wood','#80654b','wood'),dim=mat('dirty-panel','#343b43','metal'),stripe=mat('stripe','#25282b','paint');
 const cartons=['#b98e5d','#c7a477','#9e7b59','#b3a087'].map((c,i)=>mat('carton-'+i,c,'carton'));
 let seed=40391;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const pick=a=>a[Math.floor(rand()*a.length)];
 const pallet=(x,y,z,a,d)=>{
  for(const dx of [-.38,0,.38])w.box(x+dx*a,y+.055,z,.12,.11,d-.04,wood);
  for(let i=0;i<5;i++)w.box(x,y+.135,z+(i-2)*d/5,a,.05,d*.17,wood);
  w.block(x-a/2,z-d/2,x+a/2,z+d/2,y,y+.16,'climb');
  return y+.16;
 };
 const load=(x,y,z,a,h,d,kind='carton')=>{
  const material=kind==='crate'?crateWood:kind==='wrap'?wrap:pick(cartons);
  solid(x,y,z,a,h,d,material,'climb');
  if(kind==='crate'){
   for(const k of [-1,1]){
    w.box(x+k*(a/2-.045),y+h/2,z,.09,h+.008,d+.025,wood);
    w.box(x,y+h*.15,z+k*(d/2+.009),a,.09,.02,wood);
    w.box(x,y+h*.85,z+k*(d/2+.009),a,.09,.02,wood);
   }
  }else if(kind==='wrap'){
   for(const q of [.23,.48,.73])w.box(x,y+h*q,z,a+.012,.032,d+.012,rubber);
   for(const k of [-1,1])w.box(x+k*a*.3,y+h/2,z,.035,h+.018,d+.017,tape);
  }else{
   w.box(x,y+h+.003,z,a*.11,.006,d,tape);
   w.box(x,y+h*.72,z-d/2-.006,a*.25,h*.18,.012,galv);
  }
 };
 // Heavy freight racks hug the outer walls; the aisle, stair exits and
 // all existing refuge approaches remain clear on the inside of each deck.
 for(const y of X_LEVELS)for(const x of [-41.6,13.6])for(const z of [45,60,75]){
  for(const dx of [-.65,.65])for(const dz of [-1.65,1.65]){
   solid(x+dx,y,z+dz,.11,3.24,.11,blue,'rack-post');
   w.box(x+dx,y+.20,z+dz,.18,.40,.18,rail);
  }
  for(const h of [.16,1.35,2.48]){
   solid(x,y+h-.09,z,1.48,.09,3.45,deck,'shelf');
   for(const dx of [-.74,.74])w.box(x+dx,y+h-.05,z,.09,.16,3.48,orange);
   for(const [j,dz] of [-.99,0,.99].entries()){
    const height=h===2.48?.48:.64+rand()*.26;
    const base=pallet(x,y+h,z+dz,1.18,.9);
    load(x,base,z+dz,1.04,height,.82,(j===0&&h===1.35)?'wrap':(j===2&&h===.16)?'crate':'carton');
   }
  }
  // Diagonal ties are attached to the back of the rack, not the walking aisle.
  const back=x+(x<0?-.65:.65);
  w.beam([back,y+.3,z-1.6],[back,y+3.1,z+1.6],.065,.065,galv);
 }
 // Add cargo to existing low shelters ABOVE their verified 1.18 m crawl bay.
 for(const {x,y,z} of X_SHELTERS){
  for(const dx of [-.83,.67]){
   const base=pallet(x+dx,y+2.61,z,1.15,1.25);
   load(x+dx,base,z,1.04,.48+rand()*.18,1.1,rand()<.35?'wrap':'carton');
  }
  for(const dx of [-1.38,1.38])w.box(x+dx,y+.22,z-.8,.18,.44,.18,rail);
 }
 // Freestanding cargo islands flank the atrium but preserve a broad
 // four-way central run lane. Every walkable load has a cheap box collider.
 for(const x of [-25,-3])for(const z of [42,52,74,84]){
  const base=pallet(x,0,z,2.35,1.85);
  load(x-.57,base,z,1.05,.67,1.58,'crate');
  load(x+.57,base,z,1.04,.59,1.52,'carton');
  load(x+.57,base+.59,z,1.04,.53,1.52,'wrap');
  if(z===42||z===84)load(x-.57,base+.67,z,.92,.56,1.25,'carton');
 }
 // Deck fascia, fixed supports and cable runs supply architectural depth.
 // Posts occupy the very outside edge, away from lockers and rack entrances.
 for(const y of [4.5,9]){
  for(const x of [-35,7])w.box(x,y-.42,63,.24,.40,60,steel);
  for(const z of [33,93])w.box(-14,y-.42,z,42,.40,.24,steel);
  for(const x of [-42.25,14.25])for(const z of [36,51,66,81,96]){
   solid(x,y-4.5,z,.30,4.08,.30,steel,'column');
   w.box(x,y-.32,z,.53,.15,.53,galv);
  }
 }
 for(const x of [-42.6,14.6])for(let z=29;z<101;z+=8){
  w.box(x,20,z,.19,23,.23,steel);
  w.box(x,13.4,z,.12,.65,5.2,dim);
 }
 for(const z of [37,89]){
  for(const h of [15.5,19.5]){
   w.beam([-42.5,h,z],[14.5,h,z],.32,.32,steel);
   for(const x of [-35,-21,-7,7])w.beam([x,h,z],[x+3.5,h+2.5,z],.12,.12,rust);
  }
 }
 // High ventilation pipes and fixed exhaust fans: visual only, no simulation.
 for(const x of [-28,0]){
  w.beam([x,23,28],[x,23,98],.62,.62,dim);
  for(let z=30;z<100;z+=10)w.box(x,23,z,.84,.84,.16,galv);
 }
 for(const x of [-31,3]){
  w.cyl(x,18,100.65,2.25,.24,2.25,steel,Math.PI/2);
  w.cyl(x,18,100.46,1.96,.12,1.96,dark,Math.PI/2);
  for(let i=0;i<5;i++){const a=i*2*Math.PI/5;w.box(x+.83*Math.cos(a),18+.83*Math.sin(a),100.35,1.55,.38,.12,galv,0,0,a);}
  w.cyl(x,18,100.2,.36,.18,.36,steel,Math.PI/2);
 }
 // Central machine: layered grating, segmented hazard ring and overhead
 // cable housing. Thin surface decoration never creates movement bumps.
 for(const r of [3.4,5.6,7.35])for(let i=0;i<24;i++){
  const a=i*Math.PI/12,b=(i+1)*Math.PI/12;
  w.beam([-14+r*Math.cos(a),.125,63+r*Math.sin(a)],[-14+r*Math.cos(b),.125,63+r*Math.sin(b)],.037,.085,i%4===0?galv:dark);
 }
 for(let i=0;i<24;i++){
  const a=i*Math.PI/12,x=-14+7.6*Math.cos(a),z=63+7.6*Math.sin(a);
  w.box(x,.145,z,.56,.018,.35,i%2?rail:stripe,0,-a,0);
  if(i%3===0)w.box(-14+4.1*Math.cos(a),30.53,63+4.1*Math.sin(a),.35,.19,.76,red,0,-a,0);
 }
 for(let i=0;i<8;i++){
  const a=i*Math.PI/4,x=-14+5.3*Math.cos(a),z=63+5.3*Math.sin(a);
  w.beam([x,31.8,z],[-14+3.4*Math.cos(a),31.1,z-1.9*Math.sin(a)],.15,.15,rubber);
 }
 // Floor wear / caution markings and local pools of light. Only a bounded
 // nearest-eight set is shaded by the renderer, no extra light passes.
 for(const x of [-28,-0.5])for(const z of [38,48,78,88]){
  w.box(x,.012,z,3.4,.015,.07,rail);
  for(let i=0;i<5;i++)w.box(x-1.4+i*.7,.015,z+.32,.42,.012,.12,stripe,0,.43,0);
 }
 for(const x of [-25,-3])for(const z of [45,81])w.lamp(x,5.7,z);
 // Reused sign textures only; no dozens of unique atlas pages.
 for(const y of X_LEVELS)for(const x of [-39,11]){
  w.sign(x,y+2.75,25.22,3.5,.48,'GDG / FREIGHT','#353638','#e4c48c');
  w.sign(x,y+2.75,100.78,3.5,.48,'NO ACCESS AFTER SHIFT','#552a29','#f2c4a2',Math.PI);
 }
 // SECTOR X V3: dense static freight clusters. Compact primitive assets use
 // the existing instanced renderer/material atlas; no network state or rigid bodies.
 const densityStats={wallStacks:0,endStacks:0,freightRacks:0,cartons:0,wrapped:0,crates:0,drums:0};
 const spare=(x,y,z,a,h,d)=>{
  const pad=.07;
  return !w.blocks.some(b=>b[4]<y+h-.025&&b[5]>y+.025&&b[0]<x+a/2+pad&&b[2]>x-a/2-pad&&b[1]<z+d/2+pad&&b[3]>z-d/2-pad);
 };
 const palletLite=(x,y,z,a,d)=>{
  for(const dx of [-.37,0,.37])w.box(x+dx*a,y+.055,z,.12,.11,d,wood);
  w.box(x,y+.13,z,a,.05,d,wood);
  w.block(x-a/2,z-d/2,x+a/2,z+d/2,y,y+.155,'climb');
  return y+.155;
 };
 const cargoColumn=(x,y,z,a,d,heights,style)=>{
  const height=heights.reduce((sum,v)=>sum+v,0);
  w.block(x-a/2,z-d/2,x+a/2,z+d/2,y,y+height,'climb');
  for(const h of heights){
   const m=style==='wrap'?wrap:style==='crate'?crateWood:pick(cartons);
   w.box(x,y+h/2,z,a,h-.008,d,m);
   if(style==='wrap'){
    w.box(x,y+h*.48,z,a+.01,.035,d+.01,rubber);
    w.box(x,y+h+.004,z,a*.08,.008,d,tape);
    densityStats.wrapped++;
   }else if(style==='crate'){
    for(const q of [-1,1])w.box(x+q*a*.39,y+h/2,z,.075,h,d+.012,wood);
    w.box(x,y+h*.18,z-d/2-.008,a,.075,.016,wood);
    densityStats.crates++;
   }else{
    w.box(x,y+h+.004,z,a*.12,.008,d,tape);
    w.box(x,y+h*.64,z-d/2-.006,a*.23,h*.18,.012,galv);
    densityStats.cartons++;
   }y+=h;
  }
 };
 const freightStack=(x,y,z,a,d,style)=>{
  if(!spare(x,y,z,a,2.2,d))return false;
  const base=palletLite(x,y,z,a,d);
  const cw=(a-.055)/2;
  for(const q of [-1,1]){
   const heights=q<0?[.48,.52,.49]:[.56,.55,...(rand()<.65?[.38]:[])];
   cargoColumn(x+q*(cw/2+.0275),base,z,cw,d-.05,heights,q<0?style:'carton');
  }return true;
 };
 // Side wall gaps: stay outside the tested upper-floor sprint loop.
 for(const y of X_LEVELS)for(const x of [-41.6,13.6])for(const z of [52.8,68.8,88]){
  if(freightStack(x,y,z,1.35,2.35,z===68.8?'wrap':'crate'))densityStats.wallStacks++;
 }
 // Back walls: leave each locker door swing, entry and exit untouched.
 for(const y of X_LEVELS)for(const z of [26.7,99.6])for(const x of [-34,-14,-4,6]){
  if(freightStack(x,y,z,2.55,1.30,x===-14?'wrap':'carton'))densityStats.endStacks++;
 }
 // Tall ground-floor storage banks create a real warehouse silhouette.
 // The central 16m boss disk and the approach from spawn remain open.
 for(const x of [-28,0])for(const z of [35,58,68,91]){
  const a=2.45,d=3.35,h=5.1;
  if(!spare(x,0,z,a,h,d))continue;
  for(const dx of [-1.16,1.16])for(const dz of [-1.60,1.60]){
   solid(x+dx,0,z+dz,.12,h,.12,blue,'rack-post');
   w.box(x+dx,.23,z+dz,.18,.46,.18,rail);
  }
  for(const y of [.16,1.83,3.50]){
   solid(x,y-.12,z,a,.12,d,deck,'shelf');
   for(const dx of [-1.19,1.19])w.box(x+dx,y-.065,z,.10,.16,d,orange);
   for(const dz of [-.83,.83]){
    const base=palletLite(x,y,z+dz,2.08,1.38);
    cargoColumn(x,base,z+dz,1.98,1.26,y===3.50?[.62]:[.56,.56],y===1.83?'wrap':y===.16&&dz<0?'crate':'carton');
   }
  }
  w.beam([x-1.16,.35,z-1.6],[x-1.16,h-.15,z+1.6],.065,.065,steel);
  densityStats.freightRacks++;
 }
 // Low industrial drums in small groups, using a single conservative collider
 // per drum. No live machinery, particles or additional lights.
 for(const x of [-22,-6])for(const z of [31.5,94.4]){
  if(!spare(x,0,z,1.65,1.15,1.1))continue;
  for(const dx of [-.40,.40]){
   w.cyl(x+dx,.49,z,.35,.98,.35,dim);
   for(const y of [.22,.74])w.cyl(x+dx,y,z,.365,.035,.365,galv);
   w.cyl(x+dx,.995,z,.35,.035,.35,rust);
   w.block(x+dx-.35,z-.35,x+dx+.35,z+.35,0,1.013,'climb');
   densityStats.drums++;
  }
 }
 w.sectorXDensity=Object.freeze(densityStats);
 return w;
}
// Floor-aware locker interaction; doors rotate visually, collision uses a
// few short AABBs. All state belongs to the local preview/next Sector X room.
export const createXLockerState=()=>Object.fromEntries(X_LOCKERS.map(l=>[l.id,{open:0,target:0}]));
const hinge=l=>[l.x-W/2+.05,l.z-D/2];
export function insideXLocker(s,l){return Math.abs(s.y-l.y)<.18&&Math.abs(s.x-l.x)<.29&&Math.abs(s.z-l.z)<.30;}
export function xLockerHidden(s,states){return X_LOCKERS.find(l=>insideXLocker(s,l)&&states[l.id].open<.025&&states[l.id].target===0)??null;}
export function xShelfHidden(s,blocks){
 return !!s.grounded&&s.bodyHeight<1.18&&blocks.some(b=>b[6]==='shelf'&&b[4]-s.y>=1.04&&b[4]-s.y<=1.45&&s.x>b[0]+.25&&s.x<b[2]-.25&&s.z>b[1]+.25&&s.z<b[3]-.25);
}
function doorBlocks(l,open){
 const [hx,hz]=hinge(l),a=open*Math.PI/2,dx=Math.cos(a),dz=-Math.sin(a),out=[],n=open<.001||open>.999?1:6;
 for(let i=0;i<n;i++){
  const t=i*DOOR_W/n,u=(i+1)*DOOR_W/n,x=hx+dx*t,z=hz+dz*t,xx=hx+dx*u,zz=hz+dz*u;
  out.push([Math.min(x,xx)-.035,Math.min(z,zz)-.035,Math.max(x,xx)+.035,Math.max(z,zz)+.035,l.y+.035,l.y+H-.04,'x-locker-door']);
 }return out;
}
export function xDoorBlocks(states,s){
 return X_LOCKERS.filter(l=>!s||Math.abs(s.y-l.y)<2.7&&Math.hypot(s.x-l.x,s.z-l.z)<4).flatMap(l=>doorBlocks(l,states[l.id].open));
}
const overlaps=(s,b)=>s.y+.04<b[5]&&s.y+s.bodyHeight>b[4]&&Math.hypot(s.x-clamp(s.x,b[0],b[2]),s.z-clamp(s.z,b[1],b[3]))<.26;
export function xLockerTarget(s){
 const inside=X_LOCKERS.find(l=>insideXLocker(s,l));if(inside)return inside;
 return X_LOCKERS.filter(l=>Math.abs(s.y-l.y)<.35&&s.z<l.z-.25&&Math.hypot(s.x-l.x,s.z-(l.z-D/2))<2.1&&
 ((l.x-s.x)*-Math.sin(s.yaw)+(l.z-D/2-s.z)*-Math.cos(s.yaw))>0).sort((a,b)=>Math.hypot(s.x-a.x,s.z-a.z)-Math.hypot(s.x-b.x,s.z-b.z))[0]??null;
}
export function useXLocker(s,states,l=xLockerTarget(s)){
 if(!l)return '가까운 캐비넷을 바라보세요.';
 const st=states[l.id];if(Math.abs(st.target-st.open)>.03)return '문 이동 중';
 if(st.target===1&&!insideXLocker(s,l))return '안으로 들어가 E를 누르세요.';
 if(st.target===0&&!insideXLocker(s,l))for(let i=1;i<=12;i++)if(doorBlocks(l,i/12).some(b=>overlaps(s,b)))return '문 앞에서 한 걸음 물러나세요.';
 st.target=st.target===1?0:1;return st.target?'문 열림':'은신 진입';
}
export function advanceXLockers(states,dt,players){
 for(const l of X_LOCKERS){const st=states[l.id];if(st.target===st.open)continue;const next=clamp(st.open+Math.sign(st.target-st.open)*dt/.42,0,1);
  if(doorBlocks(l,next).some(b=>players.some(p=>overlaps(p,b)))){if(!st.target)st.target=1;continue;}st.open=next;
 }
}
export function buildXDoor(){
 const w=new World(),steel=w.mat('x-door','#53645e','metal'),edge=w.mat('x-door-edge','#86938b','metal'),black=w.mat('x-door-grip','#242b2b','metal');
 w.box(DOOR_W/2,H/2,0,DOOR_W,H-.08,.06,steel);
 for(let i=0;i<5;i++)w.box(DOOR_W/2,H-.35-i*.08,-.035,.65,.021,.012,black);
 w.box(DOOR_W-.15,1.02,-.055,.065,.21,.055,edge);return w;
}
export function xDoorLayers(states,group=1){
 return X_LOCKERS.map(l=>{const [x,z]=hinge(l),a=states[l.id].open*Math.PI*.5;return {group,prop:true,root:[l.x,l.y+1,l.z],matrix:new Float32Array([...basis(0,a,0).flatMap(v=>[...v,0]),x,l.y,z,1])};});
}
