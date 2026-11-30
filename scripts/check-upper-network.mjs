import assert from 'node:assert/strict';
import {createScene,newShift,step} from '../dist/mission.js';
import {upperRoutes} from '../dist/upper-routes.js';
import {updateUpperChase} from '../dist/upper-chase.js';
import {indexBlocks,queryBlocks} from '../dist/haunt-navigation.js';
import {worldBounds} from '../dist/movement.js';
for(const level of ['easy','normal','hard','hell']){
 const t=performance.now(),[w]=createScene(level),routes=upperRoutes(w.blocks),nav=indexBlocks(w.blocks.concat(worldBounds));
 console.log('UPPER_LAYOUT '+JSON.stringify({level,ms:performance.now()-t,routes,parts:w.parts.length,blocks:w.blocks.length}));
 assert(routes.length>0,'no upper routes');assert(routes.some(r=>r.parent),level+' requires a connected third floor');
 for(const r of routes){
  for(const [i,st] of r.stairs.entries()){
   const p=st.entry,goal=st.top.map((v,k)=>k===(st.axis===0?0:1)?v-st.dir*Math.min(1.0,(r.deck[k+2]-r.deck[k])/2):v);
   for(const hz of [60,120]){
    const s=Object.assign(newShift(undefined,level),{x:p[0],z:p[1],y:r.base??0,yaw:Math.atan2(p[0]-goal[0],p[1]-goal[1])});
    let max=0;for(let n=0;n<hz*4&&Math.hypot(s.x-goal[0],s.z-goal[1])>.25;n++){const before=[s.x,s.y,s.z];step(s,new Set(['KeyW']),w.blocks,1/hz);assert(Math.hypot(s.x-before[0],s.z-before[2])<=13.4/hz+.025,'unexpected horizontal warp '+r.id);assert(s.y-before[1]<=.26,'unexpected vertical warp '+r.id);max=Math.max(max,s.y);}
    assert(max>=r.top-.08,'walk stair '+r.id+'/'+i+'/'+hz+' '+JSON.stringify([s.x,s.y,s.z,max]));
    assert(Math.hypot(s.x-goal[0],s.z-goal[1])<.4,'reach landing '+r.id);
   }
  }
  const st=r.stairs[0],p=st.entry,goal=st.top.map((v,k)=>k===(st.axis===0?0:1)?v-st.dir*Math.min(1.0,(r.deck[k+2]-r.deck[k])/2):v);
  for(const kind of [0,1,2,3]){
   const entry=r.parent?routes.find(q=>q.id===r.parent).stairs[0].entry:p;const a={kind,x:entry[0],z:entry[1],yaw:0,phase:0,pursuit:true,state:'alert'},s={x:goal[0],z:goal[1],y:r.top,grounded:true};
   let hit=false,peak=0;
   for(let n=0;n<1800&&!hit;n++){const q=updateUpperChase(a,s,nav,1/60);peak=Math.max(peak,a.surfaceY??0);hit=!!q?.hit;}
   if(!hit){const x=a.x,z=a.z,y=a.surfaceY??0;console.log('UPPER_BLOCKERS '+JSON.stringify({id:r.id,actor:a,blocks:queryBlocks(nav,x-1.2,z-1.2,x+1.2,z+1.2).filter(b=>b[4]<y+2.1&&b[5]>y).map(b=>b.slice(0,9))}));}
   assert(hit&&peak>=r.top-.01,'AI climb '+r.id+'/'+kind+' '+JSON.stringify(a));
   s.y=0;s.x=entry[0];s.z=entry[1];for(let n=0;n<1800&&a.climb;n++)updateUpperChase(a,s,nav,1/60);
   assert(!a.climb&&Math.abs(a.surfaceY??0)<.001,'AI descend '+r.id+'/'+kind);
  }
  console.log('PASS UPPER '+r.id+' '+r.len+'m two stairs and four creatures');
 }
}
