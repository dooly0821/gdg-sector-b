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
export const X_BAYS=Object.freeze(X_LEVELS.flatMap((y,f)=>[{x:-39,y,z:35,id:f*2+1},{x:11,y,z:91,id:f*2+2}]));
const flights=[];
for(const x of [-32.8,4.8]){
 for(const [base,start,end] of [[0,36,48],[0,90,78],[4.5,51,61],[4.5,77,67]]) flights.push(Object.freeze({x,base,start,end,width:3.4,id:'x-stair-'+flights.length}));
}
export const X_FLIGHTS=Object.freeze(flights);
export function createSectorX(){
 const w=new World(),mat=(n,c,t='metal',e=0)=>w.mat('x-'+n,c,t,e);
 const slab=mat('slab','#77777a','concrete'),wall=mat('wall','#444b51','metal'),steel=mat('steel','#454a50'),deck=mat('deck','#69717a','metal'),rail=mat('rail','#ce9a39','paint'),dark=mat('dark','#272c32'),card=mat('carton','#b28b5d','carton'),blue=mat('rack','#405a77','paint'),orange=mat('rack-edge','#c6813e','paint'),light=mat('light','#fff3d4','plain',1.2),red=mat('red','#f04438','plain',1.0),safe=mat('safe','#9bcbb0','plain',.38),inner=mat('locker-inner','#262d30'),shell=mat('locker','#65746e'),wood=mat('pallet','#83654b','wood');
 // Renderer.prepare expects the existing floor texture slot.
 const atlasFloor=w.imageMat('x-floor-atlas','assets/floor-deck.webp');
 w.face(-14,32.5,63,.1,.1,atlasFloor);
 const floorTex=w.mat('building-slab','#898781','concrete');
 const solid=(x,y,z,a,b,c,m,kind='solid')=>{w.box(x,y+b/2,z,a,b,c,m);w.block(x-a/2,z-c/2,x+a/2,z+c/2,y,y+b,kind);};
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
   w.box(x,y+.004,z-dir*.18,width,.008,.06,rail);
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
 w.cyl(-14,.025,63,8,.05,8,dark);
 w.cyl(-14,.057,63,7.6,.014,7.6,deck);
 for(let i=0;i<32;i++){
  const a=i*Math.PI/16,x=-14+7.78*Math.cos(a),z=63+7.78*Math.sin(a);
  w.box(x,.065,z,.55,.03,.20,i%2?rail:red,0,-a,0);
 }
 w.cyl(-14,25.7,63,4.2,.48,4.2,steel);w.cyl(-14,25.4,63,3.85,.16,3.85,red);
 for(let i=0;i<8;i++){
  const a=i*Math.PI/4,x=-14+3.7*Math.cos(a),z=63+3.7*Math.sin(a);
  w.beam([x,26,z],[x,32,z],.14,.14,steel);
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
 // Six bays with open approaches and floor paint; decorative cargo elsewhere
 // is deliberately limited, leaving usable sprint and bunnyhop lanes.
 for(const {x,y,z} of X_BAYS){
  for(const dx of [-1.6,1.6])w.box(x+dx,y+.012,z,.09,.022,2.1,rail);
  for(const dz of [-1,1])w.box(x,y+.012,z+dz,3.2,.022,.09,rail);
  w.box(x,y+.028,z,1.8,.05,1.15,wood);
  w.box(x,y+.055,z,.8,.018,.32,safe);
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
