import {X_REVIVE_SECONDS} from './sector-x-motion.js';
export const xRescueFloor=y=>Math.max(1,Math.min(3,Math.round(y/4.5)+1));
export function xRescueTargets(snapshot,origin){
 if(snapshot?.phase!=='playing'||snapshot.self.hp<=0)return [];
 return snapshot.players.filter(p=>p.id!==snapshot.you&&p.hp<=0&&[p.x,p.y,p.z].every(Number.isFinite)).map(p=>{
  const dx=p.x-origin.x,dy=p.y-origin.y,dz=p.z-origin.z;
  return {p,floor:xRescueFloor(p.y),near:Math.abs(dy)<.65&&Math.hypot(dx,dz)<1.5,
   distance:Math.hypot(dx,dy,dz),direction:Math.atan2(-dx,-dz)-origin.yaw};
 }).sort((a,b)=>a.distance-b.distance||a.p.slot-b.p.slot);
}
const text=(el,s)=>{if(el.textContent!==s)el.textContent=s;};
export function updateXRescue(root,renderer,targets){
 root.hidden=!targets.length;
 for(let i=0;i<root.children.length;i++){
  const el=root.children[i],item=targets[i];el.hidden=!item;if(!item)continue;
  const {p,floor,distance,near,direction}=item;
  const q=renderer.project([p.x,p.y+.72,p.z]);
  const visible=q&&Math.abs(q[0])<.86&&Math.abs(q[1])<.74;
  const arrow=el.firstElementChild,label=el.lastElementChild;
  const symbol=visible?'✚':Math.sin(direction)>.26?'→':Math.sin(direction)<-.26?'←':Math.cos(direction)<0?'↶':'↑';
  el.classList.toggle('edge',!visible);el.classList.toggle('near',near);
  el.style.left=visible?((1+q[0])*50)+'%':'';
  el.style.top=visible?((1-q[1])*50)+'%':'';
  el.style.setProperty('--row',i);
  text(arrow,symbol);
  const percent=Math.min(100,Math.floor(Math.max(0,p.revive??0)/X_REVIVE_SECONDS*100));
  text(label,p.name+' · '+floor+'층 · '+Math.round(distance)+'m'+(near?' · E '+X_REVIVE_SECONDS+'초 유지'+(percent?' ('+percent+'%)':''):' · 구조'));
 }
}
export function drawXRescueMap(ctx,targets,tx,tz,level){
 ctx.save();
 for(const {p,floor} of targets){
  const x=tx(p.x),z=tz(p.z);
  ctx.globalAlpha=floor===level?1:.78;ctx.fillStyle='#fc596f';ctx.strokeStyle='#171116';ctx.lineWidth=2;
  ctx.beginPath();ctx.arc(x,z,6,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.strokeStyle='#fff';ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(x-3,z);ctx.lineTo(x+3,z);ctx.moveTo(x,z-3);ctx.lineTo(x,z+3);ctx.stroke();
  ctx.textAlign=x>145?'right':'left';ctx.textBaseline='middle';ctx.font='bold 9px system-ui';ctx.fillStyle='#fff0f1';ctx.strokeStyle='#171116';ctx.lineWidth=3;
  const label=floor+'F',lx=x+(x>145?-8:8);ctx.strokeText(label,lx,z);ctx.fillText(label,lx,z);
 }
 ctx.restore();
}
export function xDownedLayer(p){
 const sin=Math.sin(p.yaw),cos=Math.cos(p.yaw);
 return {group:3,root:[p.x,p.y+.2,p.z],matrix:new Float32Array([
  cos,0,-sin,0, sin,0,cos,0, 0,-1,0,0, p.x-sin*.84,p.y+.20,p.z-cos*.84,1
 ])};
}
