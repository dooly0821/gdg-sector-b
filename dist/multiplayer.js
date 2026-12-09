import {MOTION_VERSION,MAX_MOTION_BATCH,MAX_PENDING_MOTION,packMotion,motionPose,unpackMotion,copyMotionState,MOTION_HZ} from './motion-input.js?v=20261203-aircontrol';
import {cargoGlowCode} from './cargo-glow.js';
import {basis} from './world.js';
import {appendRemote,remoteAt} from './net-smoothing.js';
import {downedMatrix} from './spectator.js';
import {nudgeCoopPosition} from './movement.js?v=20261204-expert-rail';
import {step} from './mission.js?v=20261204-expert-rail';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),finite=(v,d=0)=>Number.isFinite(v)?v:d,blend=(a,b,t)=>a+(b-a)*t;
export function sampleTiming(snap,sent,received){const rtt=Math.max(0,received-sent);if(![snap.serverReceived,snap.serverSent,snap.serverTime].every(Number.isFinite))return {sample:received-Math.min(rtt*.5,500),rtt};const processing=clamp(snap.serverSent-snap.serverReceived,0,rtt),transit=(rtt-processing)*.5,age=clamp(snap.serverSent-snap.serverTime+clamp(finite(snap.simLagMs),0,350),0,1300);return {sample:received-clamp(transit+age,0,1200),rtt};}
export function pollDelay({rtt=120,players=2,collided=false,contention=0,dirty=false,playing=true,spectating=false,gap=0,random=Math.random()}){if(!playing)return 850+random*80;if(collided)return Math.min(220,35+24*contention)+random*45;if(spectating)return clamp(260-rtt,45,210)+random*22;const pressure=players>2&&gap>250?Math.min(65,(gap-250)*.18):0,target=(players>2?145:120)+pressure;return dirty?Math.max(12,30-rtt)+random*5:clamp(target-rtt,16,100)+random*18;}
// A leave can collide with another player's lifecycle lock. Retain the old
// credentials until acknowledged; 401/404 mean the membership no longer exists.
export async function retryLeave(request,room,token,pause=ms=>new Promise(r=>setTimeout(r,ms))){
 if(!room||!token)return true;
 for(let i=0;i<6;i++){try{await request('leave',{room,token});return true;}catch(e){if(e.status===401||e.status===404)return true;if(e.status&&![408,423,429,500,502,503,504].includes(e.status))return false;if(i<5)await pause(90+i*120);}}
 return false;
}
const collisionKeys=['cargo','states','parked','deliveryOrder','deliveryBays','lockers','lockerRevision','difficultyLevel','layoutRevision','carried'];
// Hold the collision geometry each pending input originally saw. Never replay
// old input against a new pickup/delivery/door snapshot from the future.
function captureMotionWorld(s){return Object.fromEntries(collisionKeys.map(k=>[k,s[k]]));}
function sameMotionValue(a,b){if(a===b)return true;if(a==null||b==null)return a==null&&b==null;if(typeof a==='number'&&typeof b==='number')return Math.abs(a-b)<1e-7;if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every((v,i)=>sameMotionValue(v,b[i]));return false;}
function sameMotionState(a,b){return !!a&&!!b&&Object.keys({...a,...b}).every(k=>sameMotionValue(a[k],b[k]));}
// Cargo snapshots are plain JSON from the room API. Compare values directly
// instead of building two copies of the JSON string on every successful poll.
export function sameCargoSnapshot(a,b){
 if(a===b)return true;
 if(!a||!b||a.length!==b.length)return false;
 for(let i=0;i<a.length;i++){
  const x=a[i],y=b[i];
  if(x===y)continue;
  if(!x||!y)return false;
  const keys=Object.keys(x),other=Object.keys(y);
  if(keys.length!==other.length)return false;
  for(let k=0;k<keys.length;k++){
   const key=keys[k];if(key!==other[k])return false;
   const u=x[key],v=y[key];
   if(u===v)continue;
   if(!Array.isArray(u)||!Array.isArray(v)||u.length!==v.length)return false;
   for(let j=0;j<u.length;j++)if(u[j]!==v[j])return false;
  }
 }
 return true;
}
export {MACROS} from './team-macro.js';
import {pendingMacro,queueMacro} from './team-macro.js';
export function quotaRetryDelay(issue,failures,random=Math.random){return ['request-quota','bandwidth-quota','rate-limited'].includes(issue)?Math.min(5000,1000*2**Math.min(3,Math.max(0,failures-1)))+random()*250:0;}
export const retryableAction=e=>!e?.status||[408,423,429,500,502,503,504].includes(e.status);
export class CoopClient{
 constructor(onState,onError,input,transport=null){this.transport=transport;this.onState=onState;this.onError=onError;this.input=input;this.room=null;this.token=null;this.snapshot=null;this.seq=0;this.inputSeq=0;this.queue=[];this.running=false;this.busy=false;this.peers=new Map();this.remoteTracks=new Map();this.motionFrames=[];this.motionSeq=0;this.motionEpoch=null;this.motionAckPose=null;this.enableMotion=false;this.retryNotBefore=0;}
 async request(op,extra={}){
  const sent=performance.now();this.lastRequestAt=sent;
  const body={op,room:this.room,token:this.token,layoutRevision:4,...extra},signal=AbortSignal.timeout(op==='sync'?3000:10000);
  const res=this.transport?await this.transport.request(body,{signal}):await fetch('/api/room',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(body),signal});
  let data;try{data=await res.json();}catch{const e=new Error('협동 서버 응답을 읽을 수 없습니다.');if(!res.ok)e.status=res.status;throw e;}
  if(!res.ok){const e=new Error(data.error||'서버 연결 오류');e.status=res.status;e.storageIssue=data.storageIssue;throw e;}
  const received=performance.now(),rtt=received-sent;
  this.rtt=this.rtt==null?rtt:blend(this.rtt,rtt,.2);
  if(data.snapshot){this.minPollMs=data.snapshot.recoveryMode===true?Math.max(180,Math.min(250,finite(data.snapshot.minPollMs,180))):0;const timing=sampleTiming(data.snapshot,sent,received);data.snapshot.netReceived=received;data.snapshot.netSample=timing.sample;data.snapshot.netRtt=rtt;data.snapshot.netTickTime=data.snapshot.serverTime-clamp(finite(data.snapshot.simLagMs),0,350);}
  return data;
 }
 accept(data){
  if(data.token)this.token=data.token;
  if(!data.snapshot)return;
  if(this.snapshot?.room===data.snapshot.room&&Number.isFinite(data.snapshot.serverTime)&&data.snapshot.serverTime<(this.snapshot.serverTime??0))return;
  const prev=this.snapshot,next=data.snapshot;
  if(prev?.room===next.room&&Number.isFinite(next.inputAck)&&Number.isFinite(prev.inputAck)&&next.inputAck<prev.inputAck)return;
  if(prev?.room===next.room&&prev.phase===next.phase){for(const k of ['states','parked','deliveryOrder','deliveryBays','lockers','powerZones','signals'])if(prev[k]&&next[k]&&JSON.stringify(prev[k])===JSON.stringify(next[k]))next[k]=prev[k];}
  if(prev?.room===next.room&&prev.phase===next.phase&&sameCargoSnapshot(prev.cargo,next.cargo))next.cargo=prev.cargo;
  if(prev?.room===next.room&&prev.motionEpoch===next.motionEpoch&&Number.isFinite(prev.motionAck)&&Number.isFinite(next.motionAck)&&next.motionAck<prev.motionAck)return;
  if(this.enableMotion&&next.motionProtocol===MOTION_VERSION){
   const ack=next.motionAck??0;
   if(this.motionEpoch!==next.motionEpoch){this.motionEpoch=next.motionEpoch;this.motionFrames=[];this.motionSeq=ack;this.motionAckPose=null;if(prev?.motionEpoch!=null){this.queue=[];this.seq=next.ack??0;}}
   const matched=this.motionFrames.find(a=>a.frame[0]===ack);if(matched)this.motionAckPose=matched.pose;
   const drained=this.motionFrames.filter(a=>a.frame[0]<=ack).length;
   this.motionFrames=this.motionFrames.filter(a=>a.frame[0]>ack);
   this.motionDrain=drained>=MAX_MOTION_BATCH-1&&this.motionFrames.length>0;
   if(next.self?.failed){this.motionFrames=[];this.motionSeq=ack;this.motionAckPose=null;}
   if(next.motionMode&&this.motionAckPose)next.netMotionPose=this.motionAckPose;
   next.netMotionAdvanced=prev?.motionEpoch!==next.motionEpoch||ack>(prev?.motionAck??-1);next.netMotionBacklog=this.motionFrames.length;
  }
  this.snapshot=next;this.room=next.room;
  if(prev?.room===next.room&&Number.isFinite(next.netReceived)&&Number.isFinite(prev.netReceived))this.snapshotGap=Math.max(0,next.netReceived-prev.netReceived);
  const now=data.snapshot.netReceived??performance.now(),seen=new Set();
  for(const p of data.snapshot.players??[]){if(p.id===data.snapshot.you||p.hidden||p.failed)continue;seen.add(p.id);const old=prev?.players?.find(v=>v.id===p.id);this.remoteTracks.set(p.id,appendRemote(old?.failed?null:this.remoteTracks.get(p.id),p,data.snapshot.netSample,now,data.snapshot.netTickTime??data.snapshot.serverTime));}
  for(const id of this.remoteTracks.keys())if(!seen.has(id))this.remoteTracks.delete(id);
  this.queue=this.queue.filter(q=>q.seq>data.snapshot.ack);
  this.onState?.(data.snapshot);
 }
 async connect(op,room=null,nickname){
  if(this.running)return;
  this.room=room;this.pendingMacro=null;this.macroSeq=0;this.macroNext=0;this.seq=0;this.inputSeq=0;this.failures=0;this.storageIssue=null;this.authFailures=0;this.connectionState='connected';this.queue=[];this.peers.clear();this.remoteTracks.clear();this.rtt=null;this.contention=0;this.retryNotBefore=0;this.dirty=false;this.motionFrames=[];this.motionSeq=0;this.motionEpoch=null;this.motionAckPose=null;
  this.accept(await this.request(op,{nickname}));this.running=true;this.poll();
 }
 async action(op,extra={}){
  if(!this.running)return;
  // Serialize start/ready with an in-flight sync rather than racing server state.
  if(this.busy){this.pendingAction={op,extra};return;}
  this.busy=true;try{const data=await this.request(op,extra);if(this.running)this.accept(data);}catch(e){if(retryableAction(e))this.pendingAction={op,extra};else this.onError?.(e);}finally{this.busy=false;}
 }
 // Preserve an already-earlier poll deadline under repeated mouse/key events.
 armPoll(run,delay,earlierOnly=false){const now=performance.now(),due=now+Math.max(0,delay);if(earlierOnly&&Number.isFinite(this.pollDue)&&this.pollDue<=due)return;clearTimeout(this.timer);this.pollDue=due;this.timer=setTimeout(()=>{this.pollDue=Infinity;run();},Math.max(0,due-now));}
 inputChanged(){if(!this.running||this.snapshot?.phase!=='playing')return;this.dirty=true;if(!this.busy&&this.runPoll){const now=performance.now();this.armPoll(this.runPoll,Math.max(0,Math.max(30,this.minPollMs??0)-(now-(this.lastRequestAt??0)),this.retryNotBefore-now),true);}}
 // Look-only changes are already captured by motion frames at the physics rate.
 // Do not restart the network timer for every mouse movement; commands and
 // movement-key edges retain the immediate inputChanged path.
 lookChanged(){if(!this.usesMotion())this.inputChanged();}
 usesMotion(){return this.enableMotion&&this.snapshot?.motionProtocol===MOTION_VERSION;}
 canRecordMotion(){return !this.usesMotion()||this.motionFrames.length<MAX_PENDING_MOTION;}
 recordMotion(s,keys,jump,slide,now){if(!this.usesMotion()||!this.canRecordMotion())return;this.motionFrames.push({frame:packMotion(++this.motionSeq,keys,s.yaw,s.pitch,jump,slide,this.snapshot?.motionCargoWorldId),pose:motionPose(s,now),world:captureMotionWorld(s)});}
 macro(id){return queueMacro(this,id,performance.now());}
 command(type,details={}){if(this.running&&this.snapshot?.phase==='playing'&&this.queue.length<64){if(this.usesMotion()&&(type==='jump'||type==='slide')){this.inputChanged();return;}this.queue.push({seq:++this.seq,type,...details,...(this.usesMotion()?{motionTick:this.motionSeq}: {})});this.inputChanged();}}
 poll(){
  if(!this.running)return;
  const run=async()=>{
   if(!this.running)return;
   const retryWait=Math.max(this.retryNotBefore-performance.now(),(this.minPollMs??0)-(performance.now()-(this.lastRequestAt??0)));if(retryWait>0){this.armPoll(run,retryWait);return;}
   let collided=false;
   if(!this.busy){
    this.busy=true;
    const pending=this.pendingAction;this.pendingAction=null;
    try{
     const input=this.input?.()??{keys:[],yaw:0,pitch:0};this.dirty=false;
     const data=await this.request(pending?.op||'sync',pending?pending.extra:{input,inputSeq:++this.inputSeq,commands:this.queue.slice(0,16),...pendingMacro(this,performance.now()),...(this.usesMotion()?{motion:{version:MOTION_VERSION,epoch:this.motionEpoch,latest:this.motionSeq,frames:this.motionFrames.slice(0,MAX_MOTION_BATCH).map(a=>a.frame)}}:{})});
     if(this.running){this.accept(data);this.failures=0;this.storageIssue=null;this.authFailures=0;this.connectionState='connected';this.retryNotBefore=0;this.contention=Math.max(0,(this.contention??0)-1);}
    }catch(e){
     if(this.running&&e.status!==423){this.dirty=true;this.failures=(this.failures??0)+1;this.storageIssue=e.storageIssue??(e.status===429?'rate-limited':null);this.connectionState='recovering';if(pending&&retryableAction(e))this.pendingAction=pending;else if(pending&&(pending.op==='sectorSelect'||pending.op==='start'))this.onError?.(e);this.authFailures=(e.status===401||e.status===404)?(this.authFailures??0)+1:0;if(this.authFailures>=3){this.connectionState='expired';this.running=false;this.onError?.(new Error('방 연결이 만료되었습니다. 메인 메뉴에서 다시 참가하세요.'));return;}if(this.failures===3)this.onError?.(new Error('서버 연결 복구 중 · 잠시 안전한 위치에서 대기하세요.'));}
     else if(this.running){collided=true;this.contention=Math.min(5,(this.contention??0)+1);if(pending)this.pendingAction=pending;}
    }finally{this.busy=false;}
   }
   if(this.running){
    const playing=this.snapshot?.phase==='playing',players=this.snapshot?.players?.length??2;
    const delay=pollDelay({playing,players,rtt:finite(this.rtt,120),collided,contention:this.contention??0,dirty:this.dirty||this.queue.length>0||this.motionDrain||this.motionFrames.length>=MAX_MOTION_BATCH/2,spectating:!!this.snapshot?.self?.failed,gap:this.snapshotGap??0});
    // Urgent queued inputs in recovery mode need not wait an extra client-side idle delay after a slow response. Keep the server floor and all failure backoff.
    const urgent=playing&&!this.snapshot?.self?.failed&&!collided&&!this.failures&&(this.dirty||this.queue.length>0||this.pendingAction||this.motionDrain);
    const wait=Math.max(urgent&&(this.minPollMs??0)>0?0:delay,(this.minPollMs??0)-(performance.now()-(this.lastRequestAt??0)),Math.min(450,(this.failures??0)*60),quotaRetryDelay(this.storageIssue,this.failures??0));if(collided||this.failures>0)this.retryNotBefore=performance.now()+wait;this.armPoll(run,wait);
   }
  };this.runPoll=run;this.pollDue=Infinity;this.armPoll(run,70+Math.random()*70);
 }
 async leave(){const room=this.room,token=this.token;this.running=false;clearTimeout(this.timer);this.pollDue=Infinity;this.room=this.token=null;this.snapshot=null;this.pendingAction=null;this.runPoll=null;this.peers.clear();this.remoteTracks.clear();this.motionFrames=[];return retryLeave(this.request.bind(this),room,token);}
}
export function peerLayers(client,s,dt,group,focusId=null){
 if(!client?.snapshot)return [];
 const layers=[],seen=new Set();
 for(const p of client.snapshot.players){
  if(p.id===client.snapshot.you||p.hidden||p.failed)continue;
  if(p.id!==focusId&&Math.hypot(p.x-s.x,p.z-s.z)>35)continue;
  seen.add(p.id);let old=client.peers.get(p.id);
  if(!old||(Math.hypot(old.x-p.x,old.z-p.z)>16&&(client.remoteTracks?.get(p.id)?.samples?.length??0)<=1)){old={...p};client.peers.set(p.id,old);}
  const alpha=1-Math.exp(-dt*20),visual=remoteAt(client.remoteTracks?.get(p.id),performance.now(),true)??p;
  for(const k of ['x','y','z','bodyHeight'])old[k]+=(visual[k]-old[k])*alpha;
  const targetSpeed=Math.hypot(finite(visual.vx),finite(visual.vz));
  old.visualSpeed=blend(finite(old.visualSpeed,targetSpeed),targetSpeed,alpha);
  old.steps=blend(old.steps+old.visualSpeed*dt,visual.steps,1-Math.exp(-dt*10));
  old.yaw+=Math.atan2(Math.sin(visual.yaw-old.yaw),Math.cos(visual.yaw-old.yaw))*alpha;
  const speed=p.failed?0:old.visualSpeed,bob=Math.sin(old.steps*10)*Math.min(.035,speed*.008),sy=Math.max(.61,Math.min(1,old.bodyHeight/1.7))*(p.failed?.25:1);
  const axes=basis(Math.sin(old.steps*5)*Math.min(.06,speed*.01),Math.PI+old.yaw,0);
  const matrix=new Float32Array([...axes.flatMap((a,i)=>[...a.map(v=>v*(i===1?sy:1)),0]),old.x,old.y+bob,old.z,1]);
  layers.push({group,matrix,root:[old.x,old.y+1,old.z],skinName:'player',skin:{name:'player',root:matrix,floor:p.grounded!==false&&!p.vault?old.y:null,state:{speed,steps:old.steps,bodyHeight:old.bodyHeight,carried:p.carried??-1,vault:!!p.vault}}});
  // The same shared parcel batch is rendered in the teammate's hands.
  if(p.carried>=0){const x=old.x-Math.sin(old.yaw)*.42,z=old.z-Math.cos(old.yaw)*.42,m=new Float32Array([...basis(0,Math.PI+old.yaw,0).flatMap(a=>[...a,0]),x,old.y+.90*sy,z,1]);layers.push({group:1,matrix:m,root:[x,old.y+1,z],prop:true,cargoGlow:cargoGlowCode(s.cargo?.[p.carried]?.special)});}
 }
 for(const id of client.peers.keys())if(!seen.has(id))client.peers.delete(id);
 return layers;
}
// Reconcile against the pose at the estimated server sample time.
export function recordCoopPrediction(s,now){
 const h=s.netHistory??=[];h.push({t:now,x:s.x,y:s.y,z:s.z,cx:s.netAppliedX??0,cz:s.netAppliedZ??0,grounded:!!s.grounded,vault:!!s.vault});
 while(h.length>180||h.length>1&&h[1].t<now-1800)h.shift();
}
function historyAt(s,time){
 const h=s.netHistory??[];if(!h.length)return null;
 if(time<=h[0].t)return time<h[0].t-120?null:h[0];
 for(let i=1;i<h.length;i++)if(h[i].t>=time){const a=h[i-1],b=h[i],u=clamp((time-a.t)/Math.max(1,b.t-a.t),0,1);return {...Object.fromEntries(['x','y','z','cx','cz'].map(k=>[k,blend(a[k],b[k],u)])),grounded:(u<.5?a:b).grounded,vault:(u<.5?a:b).vault};}
 return h[h.length-1];
}
// Rebuild the current predicted physics state from the exact acknowledged tick,
// not a horizontal translation of an already divergent collision/velocity state.
function replayAcknowledgedMotion(s,snap,blocks,client){
 const base=snap.self.motionPhysics,frames=client?.motionFrames;
 if(!base||!blocks||!Array.isArray(frames)||client.motionEpoch!==snap.motionEpoch||!snap.netMotionAdvanced||frames.length>MAX_PENDING_MOTION)return false;
 let seq=snap.motionAck;const decoded=[];for(const entry of frames){const frame=unpackMotion(entry.frame);if(!frame||frame.seq!==++seq)return false;decoded.push(frame);}if(seq!==client.motionSeq)return false;
 // Exact ACK: pending inputs already start from this checkpoint. Replaying
 // them with newly received dynamic colliders would manufacture a rollback.
 if(sameMotionState(snap.netMotionPose?.physics,base)){s.netCorrection=[0,0];s.netCorrectionAt=null;s.netRecoveryNeeded=false;return true;}
 const shadow=copyMotionState({...s,netAppliedX:0,netAppliedZ:0,coopPrediction:true,skipLockerAdvance:true,slideRequested:false},base),poses=[];
 for(let i=0;i<frames.length;i++){const frame=decoded[i];if(frames[i].world)Object.assign(shadow,frames[i].world);shadow.yaw=frame.yaw;shadow.pitch=frame.pitch;shadow.slideRequested=frame.slide;step(shadow,frame.keys,blocks,1/MOTION_HZ,frame.jump);poses.push(motionPose(shadow,frames[i].pose.t));}
 if(!['x','y','z','vx','vy','vz'].every(k=>Number.isFinite(shadow[k])))return false;
 const old=[s.x,s.y,s.z],offset=s.netViewOffset??[0,0],dx=old[0]-shadow.x,dz=old[2]-shadow.z,requested=[offset[0]+dx,offset[1]+dz],len=Math.hypot(...requested),scale=Math.min(1,.30/Math.max(len,1e-9));
 const pendingSlide=s.slideRequested;copyMotionState(s,shadow);s.slideRequested=pendingSlide;
 s.netRebaseDistance=Math.hypot(dx,old[1]-s.y,dz);s.netViewOffset=requested.map(v=>v*scale);s.netViewJump=Math.hypot(requested[0]-s.netViewOffset[0],old[1]-s.y,requested[1]-s.netViewOffset[1]);
 s.netAppliedX=s.netAppliedZ=0;s.netCorrection=[0,0];s.netCorrectionAt=null;s.netHistory=[];s.netBlockedSince=null;s.netRecoveryNeeded=false;
 for(let i=0;i<frames.length;i++)frames[i].pose=poses[i];
 return true;
}
// Camera smoothing is presentation-only; it cannot modify collision or cargo coordinates.
export function coopRenderPosition(s,position,blocks,dynamic){const offset=s.netViewOffset;if(!offset||Math.hypot(...offset)<.001)return position;const view={...s,x:position[0],y:position[1],z:position[2]};nudgeCoopPosition(view,blocks,offset[0],offset[1],dynamic);return [view.x,position[1],view.z];}
export function applyCoopSnapshot(s,snap,first=false,blocks=null,client=null){
 if(!s||!snap?.self)return;
 s.netRebaseDistance=0;s.netViewJump=0;s.netVersionedMotion=!!snap.motionMode&&!!snap.self.motionPhysics;
 const v=snap.self,hidden=!!snap.players.find(p=>p.id===snap.you)?.hidden,oldHidden=!!s.coopHidden;
 const now=finite(snap.netReceived,performance.now()),sampleAt=finite(snap.netSample,now);
 const history=snap.motionMode?snap.netMotionPose??null:historyAt(s,sampleAt),age=clamp((now-sampleAt)/1000,0,.28);
 const dx=history?v.x-history.x-((s.netAppliedX??0)-history.cx):v.x+finite(v.vx)*age-s.x;
 const dz=history?v.z-history.z-((s.netAppliedZ??0)-history.cz):v.z+finite(v.vz)*age-s.z;
 const err=Math.hypot(dx,dz),vertical=Math.abs((history?.y??s.y)-v.y);
 // Track the uncorrected authoritative residual independently of visible drag.
 if(history&&snap.netMotionAdvanced!==false){s.netAckResidual=err;s.netAckVertical=vertical;}
 const sampleAge=Math.max(0,now-sampleAt),sameLocalFloor=Math.abs((history?.y??s.y)-s.y)<.24;
 const reliable=sampleAge<230&&finite(snap.netRtt)<360&&finite(snap.simLagMs)<100;
 const speed=Math.hypot(finite(s.vx),finite(s.vz));
 const stationary=speed<.45&&Math.hypot(finite(v.vx),finite(v.vz))<.45&&!s.vault&&!v.vault;
 const verticalConflict=reliable&&sameLocalFloor&&(history?.grounded??s.grounded)&&v.grounded&&s.grounded&&vertical>.55;
 s.netFloorSince=verticalConflict&&stationary?(s.netFloorSince??now):null;
 s.netDivergenceSince=reliable&&stationary&&err>4.25?(s.netDivergenceSince??now):null;
 const mismatch=!!(history?.grounded??s.grounded)!==!!v.grounded||!!(history?.vault??s.vault)!==!!v.vault;
 s.netMismatchAt=reliable&&stationary&&mismatch?(s.netMismatchAt??now):null;
 // Ordinary delayed snapshots must not cause a multi-meter teleport.
 // Snap only on authoritative transitions or sustained, genuinely divergent collision state.
 const revived=!!s.failed&&!v.failed;
 // A running disagreement must not pre-arm a teleport on the first stopped frame.
 // Same-floor drift converges through collision-safe nudges; snap only if those
 // actually remain blocked and both sides have settled for several seconds.
 const blocked=Number.isFinite(s.netBlockedSince)&&now-s.netBlockedSince>2500;
 // A stuck worker must never be silently relocated across a wall or to
 // another storey. Keep the authoritative pose for diagnostics, but ordinary
 // gameplay only uses collision-safe nudges. Lifecycle transitions remain.
 const hard=first||revived||hidden!==oldHidden||v.failed;
 s.netRecoveryNeeded=!hard&&((reliable&&stationary&&err>4.25&&blocked&&now-(s.netDivergenceSince??now)>2500)||(verticalConflict&&stationary&&now-s.netFloorSince>1800)||(reliable&&stationary&&mismatch&&sameLocalFloor&&now-(s.netMismatchAt??now)>2500&&vertical>.85));
 if(hard){
  for(const k of ['x','y','z','vx','vy','vz','grounded','bodyHeight','steps','vault','onRail'])s[k]=v[k]??(k==='vault'?null:s[k]);
  if(v.motionPhysics)copyMotionState(s,v.motionPhysics);s.netViewOffset=[0,0];
  s.netHistory=[];s.netAppliedX=s.netAppliedZ=0;s.netCorrection=[0,0];s.netCorrectionAt=null;s.netAckResidual=0;s.netAckVertical=0;s.netMismatchAt=null;s.netDivergenceSince=null;s.netBlockedSince=null;s.netFloorSince=null;s.netHardCorrections=(s.netHardCorrections??0)+(first||revived||v.failed||hidden!==oldHidden?0:1);
 }else if(snap.motionMode&&(snap.netMotionBacklog??0)>30){
  s.netCorrection=[0,0];s.netCorrectionAt=null;
 }else if(snap.motionMode&&snap.netMotionAdvanced===false){
  // Repeated ACKs carry no new movement evidence. Do not restart an old correction.
  if(!reliable){s.netCorrection=[0,0];s.netCorrectionAt=null;}
 }else if(!s.vault&&!v.vault&&!!s.grounded===!!v.grounded&&!hidden&&(snap.motionMode?!!history:(history||sampleAge<260))&&sampleAge<350&&finite(snap.netRtt)<650&&finite(snap.simLagMs)<150){
  const dead=.07+Math.min(.24,finite(snap.netRtt)*.00035+finite(snap.simLagMs)*.0005),amount=Math.max(0,err-dead),weight=err>0?Math.min(s.grounded?3.2:1.1,amount)/err:0;
  s.netCorrection=[dx*weight,dz*weight];s.netCorrectionAt=now;
 }else s.netCorrection=[0,0];
 s.netGrounded=!!v.grounded&&!v.vault;s.netOnRail=!!v.onRail;
 if(first){s.yaw=v.yaw;s.pitch=v.pitch;}
 if(first||revived)s.coopVisualClock=snap.elapsed??0;
 for(const k of ['cargo','states','parked','deliveryOrder','deliveryBays','lockers','lockerRevision','elapsed','cargoDeadlines','shiftEvents','powerZones','signals'])s[k]=snap[k];
 s.layoutRevision=snap.layoutRevision===4?4:snap.layoutRevision===3?3:snap.layoutRevision===2?2:1;s.difficultyLevel=snap.difficulty?.level??'normal';s.startCount=snap.startCount??1;
 const prevAction=s.handAction;
 for(const k of ['carried','flashlight','handAction','failed','capturedBy','noise','horrorEvent','cargoSignalAt'])s[k]=v[k]??(k==='carried'?-1:k==='flashlight'||k==='failed'?false:null);
 if(s.handAction&&prevAction&&s.handAction.index===prevAction.index&&s.handAction.placing===prevAction.placing)
  s.handAction={...s.handAction,time:Math.max(s.handAction.time,prevAction.time)};
 if(first)s.flashAmount=v.flashAmount??0;
 s.threatWarnings=v.threatWarnings??{};if(revived||first){s.warningPaintPending=[];s.warningShown=[];}
 s.signalCooldownUntil=v.signalCooldownUntil??0;s.signalPulseUntil=v.signalPulseUntil??0;
 if(hard){s.slideTime=v.slideTime??0;s.slideCooldown=v.slideCooldown??0;s.slideExit=v.slideExit??0;s.slideRequested=false;}
 s.skipLockerAdvance=true;s.coopPrediction=true;s.coopHidden=hidden;s.id=snap.you;
 if(!hard&&!hidden&&snap.motionMode)replayAcknowledgedMotion(s,snap,blocks,client);
 s.haunt=(snap.haunt??[]).map(a=>{
  const old=s.haunt?.find(p=>p.kind===a.kind),elapsed=snap.elapsed??0;
  const fresh=!old||Math.hypot(old.x-a.x,old.z-a.z)>5||a.age+.15<(old.netAgeBase??old.age);
  const interval=elapsed-(old?.netElapsed??elapsed),rate=!fresh&&interval>.001?clamp((a.phase-(old.netPhase??old.phase))/interval,0,45):1+finite(a.speed)*(a.kind===2?5.3:2.4);
  return {...a,...(fresh?{}:{x:old.x,z:old.z,surfaceY:old.surfaceY??0,yaw:old.yaw,phase:old.phase,age:old.age,speed:old.speed}),
   netTrack:appendRemote(fresh?null:old.netTrack,a,sampleAt,now,snap.netTickTime??snap.serverTime),surfaceY:fresh?(a.surfaceY??0):(old.surfaceY??0),netTarget:[a.x,a.surfaceY??0,a.z],netYaw:a.yaw,netPhase:a.phase,netAgeBase:a.age,netElapsed:elapsed,netSince:0,netRate:rate,netSpeed:a.speed,netTimer:a.timer};
 });
}
export function advanceCoopPrediction(s,blocks,dynamic,dt,now){
 // Visual-only smoothing has no effect on the next input's physics.
 if(s.netViewOffset){const len=Math.hypot(...s.netViewOffset),next=Math.max(0,len-Math.min(len,.65*dt));s.netViewOffset=s.netViewOffset.map(v=>len>0?v*next/len:0);}
 // A stale target must not pull a moving or stopped worker during a network stall.
 if(Number.isFinite(s.netCorrectionAt)&&now-s.netCorrectionAt>450){s.netCorrection=[0,0];s.netBlockedSince=null;s.netCorrectionAt=null;}
 if(!s.coopHidden&&!!s.grounded===!!s.netGrounded&&!s.vault&&s.netCorrection){
  const [dx,dz]=s.netCorrection,len=Math.hypot(dx,dz),speed=Math.hypot(finite(s.vx),finite(s.vz));
  // Keep network reconciliation separate from movement velocity. A stationary
  // worker must not slide several metres per second, nor be dragged backwards.
  const turning=(s.hopTurnGrace??0)>0&&speed>5.46,versioned=!!s.netVersionedMotion,maxRate=versioned?(turning?.25:s.grounded?(speed<.5?.65:.55):.35):(turning?.30:s.grounded?(speed<.5?2.8:1.45):.70),limit=Math.min(1-Math.exp(-dt*6),len>0?maxRate*dt/len:0),x=s.x,z=s.z;
  let cx=dx*limit,cz=dz*limit;
  // While sprinting, bound the backwards component so a normal correction cannot reverse motion.
  if(speed>.5){const ux=s.vx/speed,uz=s.vz/speed,back=cx*ux+cz*uz,floor=-(versioned?Math.min(.12,maxRate,speed*.025):Math.min(maxRate,speed*(s.slideTime>0||turning?.025:.08)))*dt;if(back<floor){cx+=(floor-back)*ux;cz+=(floor-back)*uz;}}
  nudgeCoopPosition(s,blocks,cx,cz,dynamic);
  const mx=s.x-x,mz=s.z-z;s.netAppliedX=(s.netAppliedX??0)+mx;s.netAppliedZ=(s.netAppliedZ??0)+mz;
  s.netCorrection=[dx-mx,dz-mz];
  if(len>.25&&Math.hypot(cx,cz)>.0002&&Math.hypot(mx,mz)<.0001)s.netBlockedSince??=now;else if(Math.hypot(mx,mz)>.0001||len<.25){s.netBlockedSince=null;if(Math.hypot(mx,mz)>.0001)s.netRecoveryNeeded=false;}
  if(len<.008||Math.hypot(mx,mz)<.0001&&len>.008)s.netCorrection=[0,0];
 }
 s.coopVisualClock=(s.coopVisualClock??s.elapsed??0)+dt;
 const a=s.handAction;
 if(a){const contact=a.duration*(a.placing?.72:.17),limit=a.result?a.duration-.001:Math.max(a.time,contact-.001);a.time=Math.min(limit,a.time+dt);}
 recordCoopPrediction(s,now);
}
export function interpolateCoopHaunt(s,dt,now=performance.now()){
 for(const a of s.haunt??[]){
  if(!a.netTarget)continue;
  const t=1-Math.exp(-dt*13);a.netSince=Math.min(.32,(a.netSince??0)+dt);
  const visual=a.netTrack?.samples?.length>1?remoteAt(a.netTrack,now):null;
  // Do not add visual buffering to an imminent capture: near monsters stay
  // close to their latest authoritative position. Blend the transition.
  const distance=Math.hypot(finite(s.x)-a.netTarget[0],finite(s.z)-a.netTarget[2]),buffer=clamp((distance-4)/5,0,1);
  const target=visual?[blend(a.netTarget[0],visual.x,buffer),blend(a.netTarget[1],visual.surfaceY??0,buffer),blend(a.netTarget[2],visual.z,buffer)]:a.netTarget;
  const motion=1-Math.exp(-dt*(13+(1-buffer)*9));
  a.x+=(target[0]-a.x)*motion;a.surfaceY+=(target[1]-a.surfaceY)*motion;a.z+=(target[2]-a.z)*motion;
  const yaw=visual?a.netYaw+Math.atan2(Math.sin(visual.yaw-a.netYaw),Math.cos(visual.yaw-a.netYaw))*buffer:a.netYaw;a.yaw+=Math.atan2(Math.sin(yaw-a.yaw),Math.cos(yaw-a.yaw))*motion;
  a.speed=blend(finite(a.speed),finite(a.netSpeed),t);
  a.phase=blend(a.phase,a.netPhase+finite(a.netRate,1)*a.netSince,1-Math.exp(-dt*14));a.age=blend(a.age,a.netAgeBase+a.netSince,t);
  a.timer=Math.max(0,finite(a.netTimer)-a.netSince);
 }
}
