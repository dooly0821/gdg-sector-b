// Versioned, bounded input stream. No client-supplied position is authoritative.
export const MOTION_VERSION=1,MOTION_HZ=60,MAX_MOTION_BATCH=96,MAX_PENDING_MOTION=192;
const keys=['KeyW','KeyA','KeyS','KeyD','KeyC','ShiftLeft','ShiftRight','Space','KeyE'];
export function packMotion(seq,input,yaw,pitch,jump,slide,cargoWorldId=null){
 let mask=0;for(let i=0;i<keys.length;i++)if(input.has(keys[i]))mask|=1<<i;
 const frame=[seq,mask,yaw,pitch,(jump?1:0)|(slide?2:0)];if(Number.isSafeInteger(cargoWorldId)&&cargoWorldId>0)frame.push(cargoWorldId);return frame;
}
export function unpackMotion(frame){
 if(!Array.isArray(frame)||(frame.length!==5&&frame.length!==6)||!Number.isSafeInteger(frame[0])||frame[0]<1||!Number.isInteger(frame[1])||frame[1]<0||frame[1]>511||!Number.isFinite(frame[2])||Math.abs(frame[2])>1e4||!Number.isFinite(frame[3])||Math.abs(frame[3])>1.31||!Number.isInteger(frame[4])||frame[4]<0||frame[4]>3||(frame.length===6&&(!Number.isSafeInteger(frame[5])||frame[5]<1)))return null;
 return {seq:frame[0],keys:new Set(keys.filter((_,i)=>frame[1]&(1<<i))),yaw:frame[2],pitch:frame[3],jump:!!(frame[4]&1),slide:!!(frame[4]&2),cargoWorldId:frame[5]??null};
}
export function motionPose(s,t){return {t,x:s.x,y:s.y,z:s.z,cx:s.netAppliedX??0,cz:s.netAppliedZ??0,grounded:!!s.grounded,vault:!!s.vault,physics:copyMotionState({},s)};}

// Full deterministic movement checkpoint, server-owned; never accepted from clients.
export const MOTION_STATE_KEYS=['x','y','z','vx','vy','vz','grounded','bodyHeight','steps','vault','onRail','slideTime','slideCooldown','slideExit','jumpBuffer','hopBoosted','hopTurnGrace','airViewYaw','wasSlideKey','wasDuck','collisionRecovery','escapeRoute','escapeRetry','escapeStall','ledgeIntent'];
export function copyMotionState(target,source){for(const k of MOTION_STATE_KEYS){if(source[k]===undefined)delete target[k];else target[k]=k==='escapeRoute'&&Array.isArray(source[k])?source[k].map(p=>p.slice()):source[k];}return target;}
