import {nearbyBlocks} from './contact.js';
// Original, Source-inspired movement controller. All units are metres/seconds.
export const PHYSICS=Object.freeze({hz:120,walk:4.5,sprint:7,groundAccel:11,friction:7,stopSpeed:1.7,airAccel:22,airWish:2.65,hopTurn:24,bhopCap:13.4,gravity:18,jump:Math.sqrt(2*18*1.2),jumpHeight:1.2,crouchJumpHeight:1.0,hopHeightBonus:.35,slideExit:.24,slideTurn:2.2,slideDuration:.8,slideRecovery:.4,radius:.255,height:1.70,stepHeight:.25,groundSnap:.16,jumpBuffer:.18,skin:.001});
const P=PHYSICS,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const bounds=[[-16,-23,-14.79,12,-10,20],[-16,16,-14.79,23,-10,20],[14.55,-23,16,23,-10,20],[-16,-23,16,-21.4,-10,20],[-16,21.4,-3,22.15,-10,20],[3,21.4,16,22.15,-10,20],[11,-20,14.9,7,3.12,3.6]];
function contact(x,z,b,r){const [a,c,d,e]=b;const qx=clamp(x,a,d),qz=clamp(z,c,e),dx=x-qx,dz=z-qz,len=Math.hypot(dx,dz);if(len>=r)return null;if(len>1e-8)return [dx/len,dz/len,r-len];const sides=[[x-a,-1,0],[d-x,1,0],[z-c,0,-1],[e-z,0,1]].sort((a,b)=>a[0]-b[0]);return [sides[0][1],sides[0][2],r+sides[0][0]];}
export const worldBounds=bounds;
// Sloping rails carry the bottom and top heights at their near and far Z ends.
function blockHeight(b,z,edge){
 const slope=b[7];
 if(!slope)return b[4+edge];
 const t=clamp((z-b[1])/(b[3]-b[1]),0,1);
 return slope[edge]+(slope[edge+2]-slope[edge])*t;
}
function heightSpan(b,x,z){
 const dx=x-clamp(x,b[0],b[2]);
 return Math.sqrt(Math.max(0,P.radius*P.radius-dx*dx));
}
function railTop(b,x,z){const span=b[7]?heightSpan(b,x,z):0;return Math.max(blockHeight(b,z-span,1),blockHeight(b,z+span,1));}
// Foot support is intentionally more forgiving than the unchanged body collider.
const RAIL_SUPPORT=.34,STAIR_THICKNESS=.17;
function railSupport(b,x,z){return b[6]==='rail'&&contact(x,z,b,RAIL_SUPPORT);}
function stairBottom(b,x,z){const axis=b[8].axis??1,a=axis===0?x:z,side=axis===0?z:x,lo=axis===0?b[1]:b[0],hi=axis===0?b[3]:b[2],off=side-clamp(side,lo,hi),span=Math.sqrt(Math.max(0,P.radius*P.radius-off*off));return Math.min(stairTop(b,axis===0?a-span:x,axis===1?a-span:z),stairTop(b,axis===0?a+span:x,axis===1?a+span:z))-STAIR_THICKNESS;}
function overlaps(y,b,z,x,height=P.height){
 if(b[6]==='stair-ramp')return y<stairTop(b,x,z)-.012&&y+height>stairBottom(b,x,z)+.012;
 if(!b[7])return y<b[5]-.012&&y+height>b[4]+.012;
 const span=heightSpan(b,x,z);
 return y<Math.max(blockHeight(b,z-span,1),blockHeight(b,z+span,1))-.012&&
  y+height>Math.min(blockHeight(b,z-span,0),blockHeight(b,z+span,0))+.012;
}
// Visual treads and AI/visibility geometry remain unchanged. The player
// uses a cached, continuous floor across each tagged stair flight.
const stairCache=new WeakMap(),climbFooting=new WeakSet();
export function movementBlocks(blocks){
 if(stairCache.has(blocks))return stairCache.get(blocks);
 const groups=new Map(),out=[];
 for(const b of blocks){const meta=b[8];if(!meta?.id){if(b[6]==='climb')climbFooting.add(b);out.push(b);continue;}
  let r=groups.get(meta.id);if(!r){r=[b[0],b[1],b[2],b[3],meta.base??0,meta.top,'stair-ramp',null,meta];groups.set(meta.id,r);out.push(r);}
  else {r[0]=Math.min(r[0],b[0]);r[1]=Math.min(r[1],b[1]);r[2]=Math.max(r[2],b[2]);r[3]=Math.max(r[3],b[3]);}
 }
 const result=groups.size?out:blocks;stairCache.set(blocks,result);return result;
}
export function stairTop(b,x,z){const m=b[8],a=m.axis===0?x:z;return (m.base??0)+(m.top-(m.base??0))*clamp((a-m.low)/(m.high-m.low),0,1);}
function supportTop(b,x,z){return b[6]==='stair-ramp'?stairTop(b,x,z):b[6]==='rail'?railTop(b,x,z):blockHeight(b,z,1);}
function clip(s,nx,nz){let v=s.vx*nx+s.vz*nz;if(v<0){s.vx-=nx*v;s.vz-=nz*v;}}
// Resolve pre-existing overlaps gradually, not by projecting a worker
// through a deep collider in one frame. Never enter another solid while escaping.
function penetration(s,blocks,x=s.x,z=s.z){
 const hits=new Map();
 for(const b of blocks){if(!overlaps(s.y,b,z,x,s.bodyHeight))continue;const n=contact(x,z,b,P.radius);if(n&&n[2]>.002)hits.set(b,n[2]);}
 return hits;
}
// An overlap can have opposing normals (two racks or a crate against a
// wall). Requiring every individual depth to decrease traps the worker.
// Plan a short continuous exit through ONLY the already intersecting solids.
function escapeRoute(s,blocks,old,ix,iz){
 const radius=4,near=blocks.filter(b=>b[0]<=s.x+radius+P.radius&&b[2]>=s.x-radius-P.radius&&b[1]<=s.z+radius+P.radius&&b[3]>=s.z-radius-P.radius);
 const allowed=(x,z)=>{const h=penetration(s,near,x,z);for(const b of h.keys())if(!old.has(b))return -1;return h.size;};
 const unit=.10,limit=Math.round(radius/unit),dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
 dirs.sort((a,b)=>(b[0]*ix+b[1]*iz)/Math.hypot(...b)-(a[0]*ix+a[1]*iz)/Math.hypot(...a));
 // Direct exit is cheap for ordinary single-collider overlap.
 let best=null,score=Infinity;
 for(let k=0;k<32;k++){
  const angle=k*Math.PI/16,dx=Math.cos(angle),dz=Math.sin(angle);
  for(let d=unit;d<=radius+.001;d+=unit){
   const h=allowed(s.x+dx*d,s.z+dz*d);
   if(h<0)break;
   if(!h){const cost=d+(1-dx*ix-dz*iz)*.12;if(cost<score){score=cost;best=[[s.x+dx*d,s.z+dz*d]];}break;}
  }
 }
 if(best)return best;
 // A bent exit may be necessary at overlapping box/shelf corners.
 // Bound work to a local grid; never perform this search every frame.
 const q=[[0,0]],seen=new Map([['0,0',null]]);
 for(let i=0;i<q.length&&i<2400;i++){
  const [x,z]=q[i],key=x+','+z;
  for(const [dx,dz] of dirs){
   const nx=x+dx,nz=z+dz,k=nx+','+nz;
   if(Math.abs(nx)>limit||Math.abs(nz)>limit||seen.has(k))continue;
   const wx=s.x+nx*unit,wz=s.z+nz*unit;
   const h=allowed(wx,wz);
   if(h<0||allowed(s.x+(x+dx*.5)*unit,s.z+(z+dz*.5)*unit)<0)continue;
   seen.set(k,key);
   if(!h){const path=[];let p=k;while(p!=='0,0'){const [a,b]=p.split(',').map(Number);path.push([s.x+a*unit,s.z+b*unit]);p=seen.get(p);}return path.reverse();}
   q.push([nx,nz]);
  }
 }
 return null;
}
function recoverOverlap(s,blocks,dt,keys,surface){
 const old=penetration(s,blocks);if(!old.size){s.collisionRecovery=false;s.escapeRoute=null;s.escapeRetry=0;s.escapeStall=0;return false;}
 if(s.grounded){
  const y=s.y,top=Math.max(y,...[...old.keys()].map(b=>supportTop(b,s.x,s.z)).filter(h=>h<=y+P.stepHeight));
  if(top>y){s.y=top;if(!penetration(s,blocks).size){s.collisionRecovery=false;s.escapeRoute=null;s.escapeRetry=0;s.escapeStall=0;return false;}s.y=y;}
 }
 s.collisionRecovery=true;
 const up=+keys.has('KeyW')-+keys.has('KeyS'),side=+keys.has('KeyD')-+keys.has('KeyA'),mag=Math.hypot(up,side),yaw=s.yaw??0;
 const ix=mag?(Math.cos(yaw)*side-Math.sin(yaw)*up)/mag:0,iz=mag?(-Math.sin(yaw)*side-Math.cos(yaw)*up)/mag:0;
 const distance=Math.min(.055,3*dt),total=[...old.values()].reduce((a,b)=>a+b,0);
 const valid=(x,z)=>{const h=penetration(s,blocks,x,z);if([...h.keys()].some(b=>!old.has(b)))return null;return [...h.values()].reduce((a,b)=>a+b,0);};
 let best=null,bestScore=total;
 // Keep the established shallow-contact recovery for accessible stairs
 // and ordinary single-collider contacts. Only broaden escape when that
 // local solver cannot make progress.
 for(const scale of [1,.5])for(let i=0;i<16;i++){
  const a=i*Math.PI/8,x=s.x+Math.cos(a)*distance*scale,z=s.z+Math.sin(a)*distance*scale;
  const next=penetration(s,blocks,x,z);
  if([...next].some(([b,d])=>!old.has(b)||d>old.get(b)+.001))continue;
  const sum=[...next.values()].reduce((a,b)=>a+b,0);
  if(sum<bestScore-1e-6){best=[x,z];bestScore=sum;}
 }
 // Opposing contacts can be escaped along a flat tangent, even when
 // there is no direction which reduces every penetration.
 if(!best&&mag){const x=s.x+ix*distance,z=s.z+iz*distance,v=valid(x,z);if(v!==null&&v<=total+.00001)best=[x,z];}
 if(!best){
  for(let i=0;i<16;i++){const a=i*Math.PI/8,dx=Math.cos(a),dz=Math.sin(a),x=s.x+dx*distance,z=s.z+dz*distance,v=valid(x,z);if(v===null||v>=total-1e-6)continue;const score=v-(dx*ix+dz*iz)*.001;if(score<bestScore){best=[x,z];bestScore=score;}}
 }
 // A plateau or local minimum must not become an infinite input lock.
 if(s.escapeRoute?.length||!best||s.escapeStall>.22){
  if(!s.escapeRoute?.length&&!s.escapeRetry){s.escapeRoute=escapeRoute(s,blocks,old,ix,iz);s.escapeRetry=.25;}
  const goal=s.escapeRoute?.[0];
  if(goal){const dx=goal[0]-s.x,dz=goal[1]-s.z,len=Math.hypot(dx,dz),r=Math.min(1,distance/Math.max(len,1e-9)),x=s.x+dx*r,z=s.z+dz*r;
   if(valid(x,z)!==null){best=[x,z];if(len<=distance+.00001)s.escapeRoute.shift();}
   else{s.escapeRoute=null;s.escapeRetry=.1;}
  }
 }
 // Last resort: allow user-controlled motion inside an EXISTING overlap
 // instead of freezing. New solids still block, even during recovery.
 if(!best&&mag){const x=s.x+ix*distance,z=s.z+iz*distance;if(valid(x,z)!==null)best=[x,z];}
 if(best){const next=valid(...best);s.escapeStall=next<total-.0001?0:(s.escapeStall??0)+dt;s.x=best[0];s.z=best[1];}
 else s.escapeStall=(s.escapeStall??0)+dt;
 s.vx=s.vz=0;
 // Use the same supporting floors as normal movement. A worker touching
 // a guard rail must not fall through the deck during overlap recovery.
 const wasGrounded=s.grounded,oldY=s.y;
 if(s.grounded&&s.jumpBuffer>0){
  s.grounded=false;s.onRail=false;s.vy=Math.sqrt(2*P.gravity*jumpHeightFor(0,keys.has('KeyC')))+P.gravity*dt*.5;s.jumpBuffer=0;
 }
 const initial=penetration(s,blocks);
 advanceVertical(s,blocks,dt,surface,wasGrounded,initial);
 const final=penetration(s,blocks);
 if([...final.keys()].some(b=>!initial.has(b))){s.y=oldY;s.vy=0;s.grounded=wasGrounded;}
 return true;
}
// Try the normal accessible step before treating a surface as a wall.
function candidateStep(s,blocks,dx,dz,surface){
 const oldX=s.x,oldZ=s.z,oldY=s.y;s.x+=dx;s.z+=dz;
 // Only allow a step if the top is accessible and the full body fits.
 if(s.grounded){let top=surface(s.x,s.z,s.y);for(const b of blocks){if(b[6]==='stair-ramp'&&contact(s.x,s.z,b,P.radius-.035)){const h=stairTop(b,s.x,s.z);if(h<=s.y+P.stepHeight)top=Math.max(top,h);}else if(b[6]!=='rail'&&b[6]!=='stair-ramp'&&b[5]>s.y+.012&&b[5]<=s.y+P.stepHeight&&contact(s.x,s.z,b,P.radius+.005))top=Math.max(top,b[5]);else if(railSupport(b,s.x,s.z)&&(s.onRail||railSupport(b,oldX,oldZ)&&Math.abs(railTop(b,oldX,oldZ)-oldY)<.20)){const h=railTop(b,s.x,s.z);if(h>=oldY-.20&&h<=oldY+P.stepHeight)top=Math.max(top,h);}}
  if(top>s.y&&top-s.y<=P.stepHeight&&!blocks.some(b=>overlaps(top,b,s.z,s.x,s.bodyHeight)&&contact(s.x,s.z,b,P.radius-.002)))s.y=top;
 }

 const result=[s.x,s.y,s.z];s.x=oldX;s.y=oldY;s.z=oldZ;return result;
}
// Sweep short movements and keep the unblocked tangent. Never resolve a new
// contact by pushing through a corner, and never discard both velocity axes.
function solve(s,blocks,dx,dz,surface){
 if(Math.hypot(dx,dz)<1e-9)return;
 let rx=dx,rz=dz;
 const contacts=(x,y,z)=>{
  const hits=[];
  for(const b of blocks){if(!overlaps(y,b,z,x,s.bodyHeight))continue;const n=contact(x,z,b,P.radius);if(n&&n[2]>.001)hits.push(n);}
  return hits;
 };
 for(let pass=0;pass<4&&Math.hypot(rx,rz)>1e-7;pass++){
  const end=candidateStep(s,blocks,rx,rz,surface),hits=contacts(...end);
  if(!hits.length){[s.x,s.y,s.z]=end;return;}
  let lo=0,hi=1,at=[s.x,s.y,s.z],blocked=hits;
  for(let i=0;i<9;i++){
   const t=(lo+hi)*.5,point=candidateStep(s,blocks,rx*t,rz*t,surface),h=contacts(...point);
   if(h.length){hi=t;blocked=h;}else{lo=t;at=point;}
  }
  [s.x,s.y,s.z]=at;
  rx*=1-lo;rz*=1-lo;
  // Multiple normals at an inside corner are clipped repeatedly, with no
  // added energy. A rounded outer corner naturally changes its tangent.
  const before=Math.hypot(rx,rz);
  for(let i=0;i<3;i++)for(const [nx,nz] of blocked){
   const d=rx*nx+rz*nz;if(d<0){rx-=d*nx;rz-=d*nz;}clip(s,nx,nz);
  }
  if(Math.hypot(rx,rz)>=before-1e-9&&lo<.0001)return;
 }
}
function accelerate(s,x,z,wish,accel,dt){const add=wish-(s.vx*x+s.vz*z);if(add<=0)return;const amt=Math.min(add,accel*wish*dt);s.vx+=x*amt;s.vz+=z*amt;}
// Only momentum above ordinary sprint speed contributes to jump height.
export function jumpHeightFor(speed,duck=false){return (duck?P.crouchJumpHeight:P.jumpHeight)+P.hopHeightBonus*clamp((speed-P.sprint)/(P.bhopCap-P.sprint),0,1);}
function steerHop(s,x,z,dt,turn=P.hopTurn){
 const speed=Math.hypot(s.vx,s.vz);if(speed<2.5)return;
 const current=Math.atan2(s.vx,s.vz),goal=Math.atan2(x,z),angle=Math.atan2(Math.sin(goal-current),Math.cos(goal-current));
 if(turn===P.hopTurn&&Math.abs(angle)>.12)s.hopTurnGrace=.22;
 const next=current+clamp(angle,-turn*dt,turn*dt);
 s.vx=Math.sin(next)*speed;s.vz=Math.cos(next)*speed;
}
function advanceVertical(s,blocks,dt,surface,wasGrounded,existing=null){
 const old=s.y;s.vy-=P.gravity*dt;let next=old+s.vy*dt;
 let floor=surface(s.x,s.z,old);
 // Legacy ramp queries include an accessibility margin, not permission to snap upward on a fall.
 if(floor>old+(s.vy<=0?.065:.025))floor=0;
 for(const b of blocks){
  const rail=b[6]==='rail',bodyContact=contact(s.x,s.z,b,P.radius-.035);
  // Reuse the legal step reach on fixed climb props, but only if feet were
  // already at or over the top. Side/overhead collisions keep the old reach.
  const footOnly=!bodyContact&&b[6]==='climb'&&s.vy<=0&&old>=b[5]&&climbFooting.has(b)&&contact(s.x,s.z,b,P.radius+(wasGrounded?.005:0));
  if(!(rail?railSupport(b,s.x,s.z):bodyContact||footOnly))continue;const top=supportTop(b,s.x,s.z);if(top<=old+(s.vy<=0?.065:.025)&&top>=floor&&!blocks.some(c=>c!==b&&!existing?.has(c)&&overlaps(top,c,s.z,s.x,s.bodyHeight)&&contact(s.x,s.z,c,P.radius-.002)))floor=top;
  // The wider rail footing must not create an invisible overhead collider.
  if(!bodyContact)continue;
  const span=b[7]?heightSpan(b,s.x,s.z):0;
  const bottom=b[6]==='stair-ramp'?stairBottom(b,s.x,s.z):Math.min(blockHeight(b,s.z-span,0),blockHeight(b,s.z+span,0));
  if(s.vy>0&&old+s.bodyHeight<=bottom+.012&&next+s.bodyHeight>=bottom){next=Math.min(next,bottom-s.bodyHeight-.002);s.vy=0;}}
 if(s.vy<=0&&(next<=floor+.003||(wasGrounded&&old-floor<=P.groundSnap&&old>=floor))){s.y=floor;s.vy=0;s.grounded=true;}else{s.y=next;s.grounded=false;}
 s.onRail=s.grounded&&blocks.some(b=>railSupport(b,s.x,s.z)&&Math.abs(railTop(b,s.x,s.z)-s.y)<.035);
}
export function move(s,keys,staticBlocks,dt,jump,surface,dynamic=[],motionCarried=s.carried,impact=null){
 if(dt<=0)return;s.vx??=0;s.vz??=0;s.jumpBuffer??=0;s.hopTurnGrace=Math.max(0,(s.hopTurnGrace??0)-dt);
 const crouch=keys.has('KeyC'),pressed=keys.has('KeyV')&&!s.wasSlideKey||s.slideRequested;s.wasSlideKey=keys.has('KeyV');s.slideRequested=false;
 const wasSliding=(s.slideTime??0)>0;
 s.slideCooldown=Math.max(0,(s.slideCooldown??0)-dt);s.slideTime=Math.max(0,(s.slideTime??0)-dt);s.slideExit=Math.max(0,(s.slideExit??0)-dt);
 if(wasSliding&&!s.slideTime)s.slideExit=P.slideExit;
 if(pressed&&!s.slideTime&&!s.slideCooldown&&Math.hypot(s.vx,s.vz)>=P.sprint*.78){s.slideTime=P.slideDuration;s.slideCooldown=P.slideDuration+P.slideRecovery;s.slideExit=0;}
 const duck=crouch||s.slideTime>0,hopHeld=crouch&&keys.has('Space');
 // Explicit second Space edge only: auto-bhop continues to use the original ground jump buffer.
 if(s.xDoubleJump&&s.grounded)s.airJumpUsed=false;
 const yawDelta=Number.isFinite(s.airViewYaw)?Math.atan2(Math.sin(s.yaw-s.airViewYaw),Math.cos(s.yaw-s.airViewYaw)):0;
 s.airViewYaw=s.yaw;
 const airJump=!!(s.xDoubleJump&&!s.grounded&&jump&&!s.airJumpUsed&&!impact?.staggered);
 // Retire legacy scripted vaults; all jumps are controlled by gravity and input.
 s.vault=null;s.ledgeIntent=0;
 if(airJump)s.jumpBuffer=0;else if(jump||hopHeld)s.jumpBuffer=P.jumpBuffer;else s.jumpBuffer=Math.max(0,s.jumpBuffer-dt);
 const blocks=[...nearbyBlocks(movementBlocks(staticBlocks),s.x,s.z),...dynamic,...bounds];
 const current=s.bodyHeight??P.height,target=duck?1.06:P.height;
 const height=current+clamp(target-current,-dt*6.8,dt*5.5);
 s.bodyHeight=height<=current||!blocks.some(b=>contact(s.x,s.z,b,P.radius)&&overlaps(s.y,b,s.z,s.x,height))?height:current;
 if(recoverOverlap(s,blocks,dt,keys,surface)){s.elapsed+=dt;return;}
 const sprint=!impact?.sprintBlocked&&(keys.has('ShiftLeft')||keys.has('ShiftRight')),heavy=motionCarried>=0&&s.cargo?.[motionCarried]?.special==='heavy',up=+keys.has('KeyW')-+keys.has('KeyS'),side=+keys.has('KeyD')-+keys.has('KeyA'),mag=Math.hypot(up,side),wish=(s.bodyHeight<P.height-.01?P.walk*.55:sprint?P.sprint:P.walk)*(heavy?.85:1)*(impact?.speedScale??1);
 const x=mag?(Math.cos(s.yaw)*side-Math.sin(s.yaw)*up)/mag:0,z=mag?(-Math.sin(s.yaw)*side-Math.cos(s.yaw)*up)/mag:0;

 const preSpeed=Math.hypot(s.vx,s.vz);
 // A/D are steering inputs, never an acceleration trigger. Require actual
 // forward running momentum and unambiguous W at the instant of takeoff.
 const forwardSpeed=-Math.sin(s.yaw)*s.vx-Math.cos(s.yaw)*s.vz;
 const forwardHop=crouch&&up===1&&!keys.has('KeyA')&&!keys.has('KeyD')&&preSpeed>P.sprint*.78&&forwardSpeed>=preSpeed*.8;
 s.wasDuck=crouch;
 if(s.grounded&&s.jumpBuffer>0){
  // Compensate the semi-implicit gravity step equally at 60 and 120 Hz.
  s.vy=Math.sqrt(2*P.gravity*jumpHeightFor(preSpeed,crouch))+P.gravity*dt*.5;s.grounded=false;s.onRail=false;s.jumpBuffer=0;s.hopBoosted=false;
  // The slide remains active through takeoff; gravity alone controls Y.
  s.slideExit=0;
  if(forwardHop){const gain=Math.min(P.bhopCap,preSpeed+.88)/preSpeed;s.vx*=gain;s.vz*=gain;s.hopBoosted=true;}
 }
 if(airJump){s.airJumpUsed=true;s.vy=Math.sqrt(2*P.gravity*(duck?.85:1.0))+P.gravity*dt*.5;s.onRail=false;s.jumpBuffer=0;}
 const speedBeforeMove=Math.hypot(s.vx,s.vz),sliding=s.slideTime>0&&speedBeforeMove>P.walk;
 if(!s.grounded&&s.xDoubleJump&&mag){
  // Camera-relative air steering: rotate the existing horizontal velocity
  // with the view, then apply a bounded strafe correction. No speed injection.
  const lateral=side*(up?.42:1),len=Math.hypot(up,lateral),ax=(Math.cos(s.yaw)*lateral-Math.sin(s.yaw)*up)/len,az=(-Math.sin(s.yaw)*lateral-Math.cos(s.yaw)*up)/len;
  if(speedBeforeMove>.05){
   if(up===1&&!side){s.vx=ax*speedBeforeMove;s.vz=az*speedBeforeMove;}
   else{
    const vx=s.vx,vz=s.vz,c=Math.cos(yawDelta),sn=Math.sin(yawDelta);
    s.vx=vx*c+vz*sn;s.vz=vz*c-vx*sn;
    if(up<0&&!side&&(s.vx*ax+s.vz*az)<0){const brake=Math.max(0,1-2*dt);s.vx*=brake;s.vz*=brake;}
    const speed=Math.hypot(s.vx,s.vz),a=Math.atan2(s.vx,s.vz),goal=Math.atan2(ax,az),delta=Math.atan2(Math.sin(goal-a),Math.cos(goal-a)),next=a+clamp(delta,-(up?22:P.hopTurn)*dt,(up?22:14)*dt);
    s.vx=Math.sin(next)*speed;s.vz=Math.cos(next)*speed;
   }
  }
  // Low-speed air correction only; fast existing momentum is conserved.
  if(speedBeforeMove<P.airWish&&!sliding)accelerate(s,ax,az,P.airWish,P.airAccel,dt);
 }else if(s.grounded||sliding){
  const speed=speedBeforeMove;
  const alignment=mag&&speed>.01?(s.vx*x+s.vz*z)/speed:0;
  if(sliding){
   // Forward input preserves the actual entry momentum. No velocity floor,
   // per-tick boost or position override: collision losses remain losses.
   const friction=alignment>.15?0:alignment<-.35?(s.grounded?4.0:2.0):(s.grounded?.12:0);
   const next=Math.max(0,speed-Math.max(speed,P.stopSpeed)*friction*dt);
   s.vx*=next/speed;s.vz*=next/speed;
   if(mag&&alignment>-.35)steerHop(s,x,z,dt,P.slideTurn);
  }else{
   const exit=!crouch&&s.slideExit>0&&alignment>.15&&speed>P.walk;
   const blend=exit?1-s.slideExit/P.slideExit:1;
   const friction=exit?P.friction*blend:P.friction,next=Math.max(0,speed-Math.max(speed,P.stopSpeed)*friction*dt);
   if(speed>0){s.vx*=next/speed;s.vz*=next/speed;}
   const exitWish=exit?(sprint?P.sprint:P.walk)*(heavy?.85:1)*(impact?.speedScale??1):wish;
   if(mag)accelerate(s,x,z,exitWish,P.groundAccel,dt);
  }
 }else if(mag){
  const before=Math.hypot(s.vx,s.vz),hopControl=(crouch||s.hopBoosted)&&before>=2.5;
  // Redirect the existing momentum, without a new acceleration bonus.
  if(hopControl){
   if(up<0&&!side&&(s.vx*x+s.vz*z)<0){const brake=Math.max(0,1-2*dt);s.vx*=brake;s.vz*=brake;}
   steerHop(s,x,z,dt);
  }
  const redirected=Math.hypot(s.vx,s.vz);
  if(!hopControl)accelerate(s,x,z,P.airWish,P.airAccel,dt);
  // Preserve normal low-speed air control; fast movement and crouched air
  // steering may redirect existing momentum but cannot manufacture it.
  const cap=hopControl?Math.max(redirected,P.airWish):crouch?Math.max(before,P.airWish):Math.max(before,P.sprint*.78);
  const after=Math.hypot(s.vx,s.vz);if(after>cap){s.vx*=cap/after;s.vz*=cap/after;}
 }
 const rawSpeed=Math.hypot(s.vx,s.vz),cap=P.bhopCap*(impact?.speedScale??1);if(rawSpeed>cap){s.vx*=cap/rawSpeed;s.vz*=cap/rawSpeed;}
 // Boss-only input modifier. External impact shares the ordinary swept collision path.
 let mx=s.vx+(impact?.knockX??0),mz=s.vz+(impact?.knockZ??0),speed=Math.hypot(mx,mz);if(speed>P.bhopCap){mx*=P.bhopCap/speed;mz*=P.bhopCap/speed;speed=P.bhopCap;}
 const ox=s.x,oy=s.y,oz=s.z,wasGrounded=s.grounded;
 // Limit repeated sweep checks to reachable colliders; keep full recovery/support geometry.
 const reach=Math.max(P.radius,RAIL_SUPPORT)+speed*dt+.035,local=blocks.filter(b=>b[0]<=ox+reach&&b[2]>=ox-reach&&b[1]<=oz+reach&&b[3]>=oz-reach);
 const slices=Math.max(1,Math.ceil(speed*dt/.035));for(let i=0;i<slices;i++)solve(s,local,impact?mx*dt/slices:s.vx*dt/slices,impact?mz*dt/slices:s.vz*dt/slices,surface);
 // Bound the whole tick too, rather than accumulating solver pushes per slice.
 if(Math.hypot(s.x-ox,s.z-oz)>speed*dt+.018){s.x=ox;s.y=oy;s.z=oz;s.vx=s.vz=0;}
 s.steps+=Math.hypot(s.x-ox,s.z-oz);
 advanceVertical(s,blocks,dt,surface,wasGrounded);
 if(s.xDoubleJump&&s.grounded)s.airJumpUsed=false;
 s.elapsed+=dt;
}

// Apply small network corrections without changing input velocity or crossing walls.
export function nudgeCoopPosition(s,staticBlocks,dx,dz,dynamic=[]){
 if(!Number.isFinite(dx)||!Number.isFinite(dz)||s.vault)return;
 const blocks=[...nearbyBlocks(movementBlocks(staticBlocks),s.x,s.z),...dynamic,...bounds],n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.025));
 const rail=s.onRail&&s.netOnRail?blocks.find(b=>railSupport(b,s.x,s.z)&&Math.abs(railTop(b,s.x,s.z)-s.y)<.035):null;
 const clear=(x,z)=>(!rail||railSupport(rail,x,z)&&Math.abs(railTop(rail,x,z)-s.y)<.08)&&!blocks.some(b=>overlaps(s.y,b,z,x,s.bodyHeight??P.height)&&contact(x,z,b,P.radius));
 for(let i=0;i<n;i++){const x=s.x+dx/n,z=s.z+dz/n;if(clear(x,z)){s.x=x;s.z=z;}else{if(clear(x,s.z))s.x=x;if(clear(s.x,z))s.z=z;}}
}
