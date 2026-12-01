// View interpolation never modifies authoritative collision coordinates.
export const posePoint=s=>[s.x,s.y,s.z];
export function renderPosition(s,previous,fraction){
 const now=posePoint(s);
 if(!previous||previous.some(v=>!Number.isFinite(v))||Math.hypot(...now.map((v,i)=>v-previous[i]))>.65)return now;
 const t=Math.max(0,Math.min(1,fraction));return now.map((v,i)=>previous[i]+(v-previous[i])*t);
}
export function shiftPrevious(previous,before,after){return previous?.map((v,i)=>v+after[i]-before[i]);}
export function mouseDelta(value,sensitivity){
 if(!Number.isFinite(value))return 0;
 // Never let a single coalesced/synthetic mouse event turn the view by 180 degrees.
 const gain=.0021*Math.max(.1,Math.min(5,Number(sensitivity)||1));
 return Math.max(-.60,Math.min(.60,value*gain));
}
// Reject extreme pointer-warp events and delayed large deltas, not normal fast flicks.
export function mouseLookDelta(x,y,sensitivity,now,stamp){
 if(!Number.isFinite(x)||!Number.isFinite(y)||Math.max(Math.abs(x),Math.abs(y))>=1000)return [0,0];
 const gain=.0021*Math.max(.1,Math.min(5,Number(sensitivity)||1));
 const age=now-stamp;
 if(Number.isFinite(age)&&age>120&&Math.max(Math.abs(x),Math.abs(y))*gain>.60)return [0,0];
 return [mouseDelta(x,sensitivity),mouseDelta(y,sensitivity)];
}
// Buffered pointer events older than a render stall are not new user intent.
// Preserve fresh small movements and normal fast flicks; never replay a burst
// of stale deltas when the browser main thread resumes.
export function discardStaleLook(now,stamp,lastFrame){
 return Number.isFinite(stamp)&&stamp>0&&Number.isFinite(lastFrame)&&now-lastFrame>120&&now-stamp>90;
}
// Bound aggregate rotation, not only each individual event. Do not accumulate
// a discarded delta: otherwise input from a frozen frame is replayed later.
export function newLookGuard(){return {at:null,stamp:null,budget:.90,dropped:0};}
export function guardedLookDelta(g,x,y,sensitivity,now,stamp,lastFrame){
 const reject=()=>{g.dropped++;return [0,0];};
 if(!Number.isFinite(now)||!Number.isFinite(x)||!Number.isFinite(y))return reject();
 if(Number.isFinite(lastFrame)&&now-lastFrame>120)return reject();
 const validStamp=Number.isFinite(stamp)&&stamp>0&&stamp<=now+5;
 if(validStamp&&(now-stamp>85||g.stamp!=null&&stamp<g.stamp))return reject();
 if(g.at!=null&&now<g.at)return reject();
 if(g.at!=null)g.budget=Math.min(.90,g.budget+(now-g.at)*.024);
 g.at=now;if(validStamp)g.stamp=stamp;
 const delta=mouseLookDelta(x,y,sensitivity,now,stamp),size=Math.hypot(...delta);
 if(size>g.budget+1e-9)return reject();
 g.budget=Math.max(0,g.budget-size);return delta;
}
export function blockGameplayShortcut(e){
 return !!(e.ctrlKey||e.metaKey||e.altKey||['ControlLeft','ControlRight','AltLeft','AltRight','MetaLeft','MetaRight','Tab','F1','F5','F7','F10','F11','F12','ContextMenu'].includes(e.code));
}
export function frameBudget(raw,accumulator,tick){
 // Recover moderate 60Hz frame spikes within the existing eight-step ceiling.
 const dt=Math.max(0,Math.min(.10,tick*8,Number.isFinite(raw)?raw:0)),total=Math.max(0,Math.min(tick*8+tick*.999,accumulator+dt));
 const steps=Math.min(8,Math.floor((total+1e-9)/tick));
 return {dt,steps,remainder:Math.max(0,total-steps*tick)};
}

// React quickly to repeated severe stalls using only the existing adaptive quality range.
export function adaptiveFrame(s,rawMs,now,coop){
 const ms=Math.min(150,Math.max(0,Number.isFinite(rawMs)?rawMs:16.7));s.frameAverage=(s.frameAverage??16.7)*.90+ms*.10;
 if(s.frameAverage>24){s.slowFrames=(s.slowFrames??0)+1;s.fastFrames=0;}else if(s.frameAverage<17.6){s.fastFrames=(s.fastFrames??0)+1;s.slowFrames=0;}else{s.slowFrames=0;s.fastFrames=0;}
 s.severeFrames=rawMs>=100?Math.min(3,(s.severeFrames??0)+1):0;
 const severe=s.severeFrames>=2,slow=(s.slowFrames??0)>=(s.frameAverage>45?4:10);
 if((severe||slow)&&now-(s.lastScaleChange??-2000)>(severe||s.frameAverage>45?650:1200)){
  s.adaptiveScale=Math.max(coop?.50:.65,(s.adaptiveScale??1)-(severe||s.frameAverage>45?.15:.10));s.slowFrames=0;s.severeFrames=0;s.lastScaleChange=now;
 }
 if((s.fastFrames??0)>=240&&now-(s.lastScaleChange??-1000)>2500){s.adaptiveScale=Math.min(1,(s.adaptiveScale??1)+.05);s.fastFrames=0;s.lastScaleChange=now;}
 return ms;
}
