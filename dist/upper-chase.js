import {upperAt} from './upper-routes.js';
import {deckGoal,deckPath} from './connected-upper.js';
import {freeAt,segmentFree,navigate,recover,queryBlocks} from './haunt-navigation.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const body={r:.35,y:0,h:1.95};
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const center=(r,s)=>s.top.map((v,k)=>k===(s.axis===0?0:1)?v-s.dir*Math.min(1.0,(r.deck[k+2]-r.deck[k])/2):v);
const reset=a=>{a.navDelay=0;a.navPath=null;a.navJob=null;a.recoverPoint=null;a.navDirect=false;a.stuck=0;};
function move(a,p,speed,dt,nav,y=0){
 const from=[a.x,a.z],d=dist(from,p),q=d<speed*dt?p:from.map((v,k)=>v+(p[k]-v)*speed*dt/d);
 if(!segmentFree(nav,from,q,{...body,y},0))return false;
 if(d>.001)a.yaw+=clamp(Math.atan2(Math.sin(Math.atan2(p[0]-a.x,p[1]-a.z)-a.yaw),Math.cos(Math.atan2(p[0]-a.x,p[1]-a.z)-a.yaw)),-dt*6,dt*6);
 [a.x,a.z]=q;return d<=speed*dt+.001;
}
function walkDeck(a,r,p,speed,dt,nav){
 if(!r.decks)return move(a,p,speed,dt,nav,r.top);
 // Follow portals rather than cutting across open air. Re-evaluate the small
 // graph as the player changes corridor; never snap to a waypoint.
 const from=[a.x,a.z],path=deckPath(r,from,p);
 if(!path)return false;
 const next=path.find(q=>dist(from,q)>.005)??path.at(-1)??p;
 move(a,next,speed,dt,nav,r.top);
 return dist([a.x,a.z],p)<.05;
}
function stairClear(nav,r,i,x,z,y){
 const id='upper:'+r.id+':'+i;
 return !queryBlocks(nav,x-body.r,z-body.r,x+body.r,z+body.r).some(b=>{
  if(b[8]?.id===id||b[6]==='upper-deck'&&b[9]?.id===r.id)return false;
  if(y+.025>=b[5]||y+body.h<=b[4]+.025)return false;
  return Math.hypot(x-clamp(x,b[0],b[2]),z-clamp(z,b[1],b[3]))<body.r;
 });
}
export function updateUpperChase(a,s,nav,dt,hidden=false){
 const routes=nav.upperRoutes??[];
 // Retain a known upper-floor target during a jump within that floor's footprint.
 // Do not mistake a player below the deck or falling outside it for an upper target.
 const target=!hidden&&!s.failed?(s.grounded?upperAt(routes,s):
  a.climb?.upper?routes.find(r=>(r.id===a.climb.id||r.parent===a.climb.id)&&s.y>=r.top-.05&&s.y<=r.top+1.8&&upperAt([r],{...s,y:r.top})):null):null;
 let c=a.climb;
 if(c&&!c.upper)return null;
 if(!c){
  if(!target||!a.pursuit||dist([a.x,a.z],[s.x,s.z])>(target.decks?48:26))return null;
  const first=target.parent?routes.find(r=>r.id===target.parent):target;if(!first)return null;
  const side=dist([a.x,a.z],first.stairs[0].entry)<=dist([a.x,a.z],first.stairs[1].entry)?0:1;
  c=a.climb={upper:true,id:first.id,side,stage:'approach',progress:0,clock:0,blocked:0};reset(a);
 }
 const r=routes.find(r=>r.id===c.id);
 if(!r){a.climb=null;return null;}
 const active=target?.id===r.id||target?.parent===r.id,base=r.base??0;let stair=r.stairs[c.side];
 a.pursuit=true;a.aggression=Math.min(1,(a.aggression??0)+dt*2);a.phase+=dt*5;a.timer=0;a.speed=2.6;
 if(c.stage==='approach'){
  if(!active){a.climb=null;a.state='search';reset(a);return null;}
  a.state='climbApproach';
  if(dist([a.x,a.z],stair.bottom)<.10){c.stage='up';c.progress=0;c.blocked=0;return {handled:true};}
  const goal=dist([a.x,a.z],stair.entry)<.25?stair.bottom:stair.entry;
  // Approach the first tread directly only once the ground approach is reached.
  const aim=dist([a.x,a.z],stair.bottom)<1.05?stair.bottom:navigate(a,goal,nav,body,dt,32);
  const old=[a.x,a.z];
  if(aim===stair.bottom){const d=dist(old,aim),q=d<dt*2.6?aim:old.map((v,k)=>v+(aim[k]-v)*dt*2.6/d);if(stairClear(nav,r,c.side,...q,0)){[a.x,a.z]=q;}}
  else if(aim)move(a,aim,2.6,dt,nav);else recover(a,nav,body,goal,dt);
  c.blocked=dist(old,[a.x,a.z])<.0001?c.blocked+dt:0;
  if(c.blocked>4){a.climb=null;a.state='search';reset(a);return null;}
  return {handled:true};
 }
 if(c.stage==='approachUpper'||c.stage==='returnBase'){
  const entering=c.stage==='approachUpper',p=entering&&c.aligned?stair.bottom:stair.entry,from=[a.x,a.z],d=dist(from,p),q=d<dt*2.2?p:from.map((v,k)=>v+(p[k]-v)*dt*2.2/d);
  a.state='climbTop';
  if(entering&&!c.aligned&&r.decks){const parent=routes.find(x=>x.id===r.parent);if(parent){walkDeck(a,parent,p,2.2,dt,nav);a.surfaceY=base;}}
  else if(stairClear(nav,r,c.side,...q,base)){[a.x,a.z]=q;a.surfaceY=base;c.blocked=0;}else c.blocked+=dt;
  if(dist([a.x,a.z],p)<(entering&&!c.aligned&&r.decks?.length?.05:.002)){
   if(entering&&!c.aligned){c.aligned=true;return {handled:true};}
   if(entering){c.stage='up';c.progress=0;}
   else{const parent=routes.find(x=>x.id===r.parent);if(!parent){a.climb=null;return null;}const side=dist([a.x,a.z],parent.stairs[0].top)<=dist([a.x,a.z],parent.stairs[1].top)?0:1;a.climb={upper:true,id:parent.id,side,stage:'top',progress:1,clock:0,blocked:0};}
  }
  return {handled:true};
 }
 if(c.stage==='up'||c.stage==='down'){
  const up=c.stage==='up';a.state=up?'climbUp':'climbDown';
  const p=clamp(c.progress+(up?1:-1)*dt*2.1/dist(stair.bottom,stair.top),0,1),q=stair.bottom.map((v,k)=>v+(stair.top[k]-v)*p),y=base+(r.top-base)*p;
  if(stairClear(nav,r,c.side,...q,y)){[a.x,a.z]=q;a.surfaceY=y;c.progress=p;c.blocked=0;}
  else {c.blocked+=dt;if(c.blocked>1&&up){c.stage='down';c.blocked=0;}}
  if(up&&c.progress>=1){c.stage='landing';c.clock=0;}
  if(!up&&c.progress<=0){if(r.parent){c.stage='returnBase';return {handled:true};}a.climb=null;a.surfaceY=0;a.state='search';reset(a);return null;}
  if(up&&!active)c.stage='down';
  return {handled:true};
 }
 if(c.stage==='landing'){
  a.state='climbTop';if(move(a,center(r,stair),2.4,dt,nav,r.top)){c.stage='top';c.clock=0;}return {handled:true};
 }
 if(c.stage==='top'){
  a.state='climbTop';if(target?.parent===r.id){const side=dist([a.x,a.z],target.stairs[0].entry)<=dist([a.x,a.z],target.stairs[1].entry)?0:1;a.climb={upper:true,id:target.id,side,stage:'approachUpper',progress:0,clock:0,blocked:0};return {handled:true};}if(!active){c.side=dist([a.x,a.z],r.stairs[0].top)<=dist([a.x,a.z],r.stairs[1].top)?0:1;c.stage='exit';return {handled:true};}
  const p=r.decks?deckGoal(r,s.x,s.z):[clamp(s.x,r.deck[0]+.45,r.deck[2]-.45),clamp(s.z,r.deck[1]+.45,r.deck[3]-.45)];
  if(dist([a.x,a.z],[s.x,s.z])<.85&&Math.abs(s.y-r.top)<.28&&segmentFree(nav,[a.x,a.z],[s.x,s.z],{...body,y:r.top},0)){a.state='climbWindup';a.speed=0;c.clock+=dt;return {handled:true,hit:c.clock>.65};}
  c.clock=0;walkDeck(a,r,p,2.5,dt,nav);return {handled:true};
 }
 if(c.stage==='exit'){
  stair=r.stairs[c.side];a.state='climbTop';
  if(!c.exitAligned){if(walkDeck(a,r,center(r,stair),2.4,dt,nav))c.exitAligned=true;return {handled:true};}
  if(move(a,stair.top,2.4,dt,nav,r.top)){c.progress=1;c.stage='down';}return {handled:true};
 }
 return {handled:true};
}
