import assert from 'node:assert/strict';
import {createScene,newShift,step} from '../dist/mission.js';
import {upperRoutes,upperAt} from '../dist/upper-routes.js';
import {deckPath,onDeck,routeDecks} from '../dist/connected-upper.js';
import {updateUpperChase} from '../dist/upper-chase.js';
import {indexBlocks,freeAt,queryBlocks} from '../dist/haunt-navigation.js';
import {worldBounds,PHYSICS} from '../dist/movement.js';
import {createRoom,operateRoom,snapshot,serializeRoom} from '../server/room-core.js';
import {applyCoopSnapshot} from '../dist/multiplayer.js';
const intersect=(a,b)=>a[0]<b[2]-1e-5&&a[2]>b[0]+1e-5&&a[1]<b[3]-1e-5&&a[3]>b[1]+1e-5&&a[4]<b[5]-1e-5&&a[5]>b[4]+1e-5;
const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const walk=new Set(['KeyW']),run=new Set(['KeyW','ShiftLeft']),empty=new Set();
for(const level of ['easy','normal','hard','hell']){
 const t=performance.now(),[w]=createScene(level,3),buildMs=performance.now()-t,[old]=createScene(level,2),[base]=createScene(level,1),nav=indexBlocks(w.blocks.concat(worldBounds)),routes=upperRoutes(w.blocks);
 const before=upperRoutes(old.blocks),extra=w.blocks.filter(b=>b[6]==='upper-link');
 assert.equal(routes.length,before.length);
 for(const b of extra){
  const hit=base.blocks.concat(worldBounds).find(x=>intersect([...b.slice(0,4),b[4],b[5]+2.05],x));
  assert(!hit,'old geometry overlap '+JSON.stringify({level,b,hit}));
  const stair=w.blocks.find(x=>x[8]?.id?.startsWith('upper:')&&intersect([...b.slice(0,4),b[4],b[5]+2.05],x));
  assert(!stair,'stair headroom overlap '+JSON.stringify({level,b,stair}));
 }
 let totalLen=0,walked=0,ghostTests=0,peakTick=0,maxShift=0,maxUp=0,ghostMax=0,ghostVertical=0;
 for(const r of routes){
  assert(r.decks?.length>1);
  const oldR=before.find(q=>q.id===r.id);
  assert.deepEqual(r.deck,oldR.deck);assert.deepEqual(r.stairs,oldR.stairs);
  for(const path of r.paths){
   const len=path.slice(1).reduce((n,p,i)=>n+d(p,path[i]),0);totalLen+=len;
   for(const hz of [60,120]){
    const dt=1/hz,s=Object.assign(newShift(undefined,level),{x:path[0][0],z:path[0][1],y:r.top,grounded:true});
    const walkTo=(goal,keys)=>{
     let arrived=false;for(let n=0;n<hz*22;n++){const gap=d([s.x,s.z],goal);if(gap<.20){arrived=true;break;}
      const prev=[s.x,s.y,s.z];s.yaw=Math.atan2(s.x-goal[0],s.z-goal[1]);const a=performance.now();step(s,keys,w.blocks,dt);peakTick=Math.max(peakTick,performance.now()-a);
      const shift=d([s.x,s.z],[prev[0],prev[2]]);maxShift=Math.max(maxShift,shift);maxUp=Math.max(maxUp,s.y-prev[1]);
      assert(shift<=PHYSICS.bhopCap*dt+.03,'player position jump');assert(Math.abs(s.y-r.top)<.12,'player left deck '+JSON.stringify({level,id:r.id,goal,position:[s.x,s.y,s.z]}));
     }
     assert(arrived,'walk blocked '+JSON.stringify({level,id:r.id,goal,pos:[s.x,s.y,s.z]}));
     for(let j=0;j<hz/4;j++)step(s,empty,w.blocks,dt);
    };
    for(const goal of path.slice(1))walkTo(goal,walk);
    for(const goal of path.slice(0,-1).reverse())walkTo(goal,walk);
    assert(upperAt(routes,s)?.id===r.id);walked++;
   }
   const goal=path.at(-1);
   const ground=r.parent?routes.find(q=>q.id===r.parent):r;
   for(const kind of [0,1,2,3]){
    const entry=ground.stairs[kind%2].entry,a={kind,x:entry[0],z:entry[1],yaw:0,phase:0,pursuit:true,state:'alert'},s={x:goal[0],z:goal[1],y:r.top,grounded:true};
    let hit=false;
    for(let n=0;n<5400&&!hit;n++){
     const prev=[a.x,a.surfaceY??0,a.z],res=updateUpperChase(a,s,nav,1/60);hit=!!res?.hit;
     ghostMax=Math.max(ghostMax,d([a.x,a.z],[prev[0],prev[2]]));ghostVertical=Math.max(ghostVertical,Math.abs((a.surfaceY??0)-prev[1]));
     if(!res&&a.climb===null)break;
    }
    if(!hit)console.log('CHASE_BLOCKED '+JSON.stringify({id:r.id,kind,actor:a,near:queryBlocks(nav,a.x-.7,a.z-.7,a.x+.7,a.z+.7).filter(b=>b[4]<(a.surfaceY??0)+2.1&&b[5]>(a.surfaceY??0)).map(b=>b.slice(0,9))}));
    assert(hit,'ghost cannot reach end '+JSON.stringify({level,id:r.id,kind,goal,actor:a}));
    s.x=entry[0];s.z=entry[1];s.y=0;
    for(let n=0;n<5400&&a.climb;n++)updateUpperChase(a,s,nav,1/60);
    assert(!a.climb&&Math.abs(a.surfaceY??0)<.001,'ghost cannot descend '+JSON.stringify({level,id:r.id,kind,actor:a}));
    ghostTests++;
   }
  }
  console.log('CONNECTED_ROUTE '+JSON.stringify({level,id:r.id,paths:r.paths.length,length:r.paths.reduce((n,p)=>n+p.slice(1).reduce((m,x,i)=>m+d(x,p[i]),0),0),pieces:r.decks.length}));
 }
 assert(ghostMax<.2&&ghostVertical<.2,'creature warp');
 console.log('CONNECTED_RESULT '+JSON.stringify({level,totalLen,walked,ghostTests,buildMs,peakTick,maxShift,maxUp,ghostMax,ghostVertical,parts:w.parts.length,oldParts:old.parts.length,blocks:w.blocks.length,oldBlocks:old.blocks.length}));
}
for(const revision of [1,2,3]){
 const now=100000,{room,player}=createRoom('REV'+revision,now,'Host',revision);
 const guest=operateRoom(room,{op:'join',nickname:'Newest',layoutRevision:3},now);
 assert.equal(guest.snapshot.layoutRevision,revision);
 assert.equal(JSON.parse(serializeRoom(room)).layoutRevision,revision);
 if(revision>1)assert.throws(()=>operateRoom(room,{op:'join',nickname:'Old',layoutRevision:revision-1},now),e=>e.status===409);
 const s=newShift();applyCoopSnapshot(s,snapshot(room,player),true);assert.equal(s.layoutRevision,revision);
}
console.log('PASS revision 1/2/3 compatibility');
