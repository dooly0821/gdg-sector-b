// Shared 60 Hz input checkpoints; each checkpoint uses two approved 120 Hz movement steps.
import {move,PHYSICS} from './sector-x-movement.js';
import {xDoorBlocks,xLockerHidden,xShelfHidden} from './sector-x-map.js';
import {tickImpact} from './sector-x-encounter.js';
import {solidBodyCells} from './sector-x-body.js';
export const X_REVIVE_SECONDS=1.3;
export const X_MOTION_HZ=60,X_DT=1/X_MOTION_HZ,X_MAX_BATCH=48,X_MAX_QUEUE=36;
export const X_INPUT_TIMEOUT_MS=650,X_MOTION_CREDIT=36;
// Bound speculative motion without throwing away its sequence history.
export const X_PREDICTION_LIMIT=24,X_HOLD_FRESH_SECONDS=.25;
// A tap during a recoverable prediction hold expires by its own age,
// not the timestamp of a different button pressed afterwards.
export function expiredXInputEdges(at,now){return {jump:now-at.jump>220,slide:now-at.slide>220,use:now-at.use>220};}
const keys=['KeyW','KeyA','KeyS','KeyD','KeyC','KeyV','ShiftLeft','ShiftRight','Space','KeyE'];
export function encodeXMotion(seq,held,yaw,pitch,jump,useSeq=0){let mask=0;for(let i=0;i<keys.length;i++)if(held.has(keys[i]))mask|=1<<i;return [seq,mask,yaw,pitch,jump?1:0,useSeq];}
export function decodeXMotion(f){if(!Array.isArray(f)||f.length!==6||!Number.isSafeInteger(f[0])||f[0]<1||!Number.isInteger(f[1])||f[1]<0||f[1]>1023||!Number.isFinite(f[2])||Math.abs(f[2])>Math.PI*2||!Number.isFinite(f[3])||Math.abs(f[3])>1.31||![0,1].includes(f[4])||!Number.isSafeInteger(f[5])||f[5]<0)return null;return {seq:f[0],keys:new Set(keys.filter((_,i)=>f[1]&(1<<i))),yaw:f[2],pitch:f[3],jump:!!f[4],useSeq:f[5]};}
export function stepXMotion(s,p,input,blocks,lockers,body=[]){
 const dt=1/PHYSICS.hz;s.yaw=input.yaw;s.pitch=input.pitch;
 for(let i=0;i<2;i++){const hidden=!!(xLockerHidden(s,lockers)||xShelfHidden(s,blocks)),impact=tickImpact(p,dt,hidden),staggered=!!impact?.staggered;if(staggered){s.jumpBuffer=0;s.slideTime=0;s.slideExit=0;s.slideRequested=false;s.vx=s.vz=0;}
  const held=staggered?new Set(input.keys.has('KeyC')?['KeyC']:[]):input.keys;
  move(s,held,blocks,dt,i===0&&input.jump&&!staggered,()=>0,[...xDoorBlocks(lockers,s),...solidBodyCells(s,body)],s.carried,impact);
 }
}
