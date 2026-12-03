import assert from 'node:assert/strict';
import {createRoom,operateRoom,tickRoom,serializeRoom} from '../server/room-core.js';
import {createScene,step,newShift,forward} from '../dist/mission.js';
import {upperRoutes} from '../dist/upper-routes.js';
import {updateUpperChase} from '../dist/upper-chase.js';
import {indexBlocks,segmentFree} from '../dist/haunt-navigation.js';
import {worldBounds} from '../dist/movement.js';
import {warningList} from '../dist/threat-warning.js';
import {findReviveTarget} from '../dist/revive.js';
let seed=20261201;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const dt=1/60,started=performance.now(),level=process.env.QA_LEVEL??'normal',blocks=createScene(level,2)[0].blocks,nav=indexBlocks(blocks.concat(worldBounds)),routes=upperRoutes(blocks),body={r:.28,y:0,h:1.7};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function roomFor(){let now=100000;const {room,player}=createRoom('HAUNT3',now,'QA Worker 1',2),players=[player];
 for(let i=2;i<=Number(process.env.QA_PLAYERS??3);i++){const j=operateRoom(room,{op:'join',nickname:'QA Worker '+i,layoutRevision:2},now);players.push(Object.values(room.players).find(p=>p.token===j.token));}
 operateRoom(room,{op:'start',token:player.token,level},now);for(const p of players)operateRoom(room,{op:'ready',token:p.token},now);return {room,players,now};}
function send(ctx,p,keys,commands=[]){return operateRoom(ctx.room,{op:'sync',token:p.token,inputSeq:(p.lastInputSeq??0)+1,input:{keys,yaw:p.state.yaw,pitch:p.state.pitch,warningAck:warningList(p.state).map(w=>w.id)},commands},ctx.now);}
function advance(ctx,ms){ctx.now+=ms;for(const p of ctx.players)p.lastSeen=ctx.now;tickRoom(ctx.room,ctx.now);}
if(process.env.QA_TARGETED==='1'){
 // Existing normal map layout, direct isolated test of a legitimate jump while chased.
 const r=routes.find(x=>x.parent),parent=routes.find(x=>x.id===r.parent),st=parent.stairs[0],goal={x:(r.deck[0]+r.deck[2])/2,y:r.top,z:(r.deck[1]+r.deck[3])/2,grounded:true};
 for(const kind of [0,1,2,3]){const a={kind,x:st.entry[0],z:st.entry[1],yaw:0,phase:0,pursuit:true,state:'alert'};
 for(let n=0;n<600;n++){updateUpperChase(a,goal,nav,dt);if(a.climb?.stage==='up'&&a.surfaceY>.5)break;}
 assert.equal(a.climb?.stage,'up');const before=a.surfaceY;
 const jumping={...goal,y:goal.y+.6,grounded:false};
 for(let i=0;i<12;i++)updateUpperChase(a,jumping,nav,dt);
 console.log('JUMP_CHASE '+JSON.stringify({level,kind,before,after:a.surfaceY,stage:a.climb?.stage}));assert.equal(a.climb?.stage,'up','player jumping on upper floor must not reverse creature down stairs');assert(a.surfaceY>before);const lower={...goal,y:0,grounded:true};updateUpperChase(a,lower,nav,dt);assert.equal(a.climb?.stage,'down','actual departure must release upper pursuit');}
 process.exit(0);
}
// Natural director, actual server movement and AI, no forced spawn or invulnerability.
// A simple escape bot uses collision-free steering, periodic jump, and real revive/use.
let total=0,rounds=0,maxTick=0,maxWarp=0,maxVertical=0,captures=0,revives=0,spawns=0,warnings=0,signals=0,lures=0,activeTicks=0,pursuitTicks=0,states=new Set(),kinds=new Set(),maxBytes=0,stalls=0;const maxTime=Number(process.env.QA_SECONDS??180);
while(total<maxTime&&rounds<Math.max(12,Math.ceil(maxTime/15))){
 const ctx=roomFor(),q=ctx.room.shared;rounds++;let lastEvent=0,seen=new Set(),motion=new Map(),old=new Map();
 for(let t=0;t<maxTime*10&&total<maxTime&&ctx.room.phase==='playing';t++){
  for(const [i,p] of ctx.players.entries()){
   const s=p.state;if(s.failed){send(ctx,p,[]);continue;}
   const ghosts=q.haunt.filter(a=>a.state!=='disappear'&&a.state!=='ceilingStalk'),near=ghosts.sort((a,b)=>distance(a,s)-distance(b,s))[0],down=ctx.players.find(a=>a!==p&&a.state.failed);
   let angle=s.yaw,best=-Infinity,keys=['KeyW','ShiftLeft'];
   const prev=motion.get(p.id)??{x:s.x,z:s.z,angle:s.yaw};const bodyAt={...body,y:s.y};
   const rescue=down&&distance(s,down.state)<9&&Math.abs(s.y-down.state.y)<.8&&(!near||distance(s,near)>4.5);
   if(rescue&&distance(s,down.state)<1.75){keys=['KeyE'];angle=Math.atan2(s.x-down.state.x,s.z-down.state.z);}
   else {
    for(let j=0;j<16;j++){
     const a=j*Math.PI/8,px=s.x-Math.sin(a)*1.05,pz=s.z-Math.cos(a)*1.05;
     if(!segmentFree(nav,[s.x,s.z],[px,pz],bodyAt,0))continue;
     let score=near&&distance(s,near)<16?Math.hypot(px-near.x,pz-near.z)*3:Math.cos(a-prev.angle)*1.3+Math.sin(a+i+t/25)*.3;
     if(rescue)score-=Math.hypot(px-down.state.x,pz-down.state.z)*4;
     if(score>best){best=score;angle=a;}
    }
    if(!Number.isFinite(best)){keys=['KeyW','ShiftLeft','Space'];angle=s.yaw+.7;}
   }
   motion.set(p.id,{x:s.x,z:s.z,angle});s.yaw=angle;s.pitch=0;const commands=[];
   if(t%90===i*10&&!s.flashlight)commands.push({seq:p.commandSeq+1,type:'torch'});
   else if(s.flashlight&&near&&distance(s,near)<12&&t%40===i*5)commands.push({seq:p.commandSeq+1,type:'signal',yaw:angle,pitch:0});
   else if(t%43===i*4&&keys.includes('KeyW'))commands.push({seq:p.commandSeq+1,type:'jump'});else if(t%60===i*7&&keys.includes('ShiftLeft'))commands.push({seq:p.commandSeq+1,type:'slide'});
   send(ctx,p,keys,commands);
  }
  for(let j=0;j<6;j++){
   const before=ctx.players.map(p=>[p.state.x,p.state.y,p.state.z]),priorGhosts=q.haunt.map(a=>({id:a.warningId,x:a.x,z:a.z}));
   const a=performance.now();advance(ctx,1000/60);maxTick=Math.max(maxTick,performance.now()-a);
   for(const [i,p] of ctx.players.entries()){const s=p.state;assert(['x','y','z','yaw','pitch','vx','vy','vz'].every(k=>Number.isFinite(s[k])));maxWarp=Math.max(maxWarp,Math.hypot(s.x-before[i][0],s.z-before[i][2]));maxVertical=Math.max(maxVertical,s.y-before[i][1]);}
   for(const a of q.haunt){assert(Number.isFinite(a.x)&&Number.isFinite(a.z)&&Number.isFinite(a.surfaceY??0));states.add(a.state);kinds.add(a.kind);if(a.warningId&&!seen.has(a.warningId)){seen.add(a.warningId);spawns++;}if(a.pursuit)pursuitTicks++;if(a.state==='lure')lures++;const prior=priorGhosts.find(b=>b.id&&b.id===a.warningId);if(prior&&a.pursuit&&Math.hypot(a.x-prior.x,a.z-prior.z)<.00001&&a.speed>1)stalls++;}
   if(q.haunt.length)activeTicks++;
  }
  total+=.1;warnings+=ctx.players.reduce((n,p)=>n+warningList(p.state).length,0);
  for(const e of ctx.room.events.filter(e=>e.seq>lastEvent)){if(e.type==='capture')captures++;if(e.type==='revive')revives++;if(e.type==='signal')signals++;lastEvent=Math.max(lastEvent,e.seq);}
  if(t%100===0)maxBytes=Math.max(maxBytes,serializeRoom(ctx.room).length);
 }
 console.log('CHASE_ROUND '+JSON.stringify({level,rounds,phase:ctx.room.phase,elapsed:q.elapsed,total,spawns,captures,revives,signals}));
}
console.log('CHASE_RESULT '+JSON.stringify({level,seconds:total,rounds,spawns,kinds:[...kinds],captures,revives,signals,lureTicks:lures,activeTicks,pursuitTicks,warningSamples:warnings,stalledActorTicks:stalls,states:[...states],maxWarp,maxVertical,maxTick,maxBytes,realSeconds:(performance.now()-started)/1000}));
assert(total>=maxTime-.1,'all bots eliminated too frequently');assert(spawns>0&&pursuitTicks>0,'no natural chase');assert(maxWarp<.5,'horizontal position jump');assert(maxVertical<.5,'upward position jump');
