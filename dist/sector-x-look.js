import {guardedLookDelta} from './frame-pacing.js';
// A fresh hardware mouse event after a render stall is new intent; stale
// events and pointer warps still fail the shared look guard.
export function sectorXLookDelta(g,x,y,sensitivity,now,stamp,lastFrame){
 if(Number.isFinite(lastFrame)&&now-lastFrame>120){
  if(!Number.isFinite(stamp)||stamp<=0||stamp>now+5||now-stamp>45)return [0,0];
  return guardedLookDelta(g,x,y,sensitivity,now,stamp,now);
 }
 return guardedLookDelta(g,x,y,sensitivity,now,stamp,lastFrame);
}
