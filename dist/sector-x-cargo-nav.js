import {X_CARGO_HELD} from './sector-x-cargo-spawn.js?v=20261204-drop-spacing';
// Read-only HUD: use the same stock and clock as the pickup/render logic.
export function cargoWaypoints(player,stock,elapsed){
 if(!player||![player.x,player.y,player.z,elapsed].every(Number.isFinite))return [];
 const floor=Math.max(1,Math.min(3,Math.round(player.y/4.5)+1));
 return (stock??[]).filter(p=>p.ready!==X_CARGO_HELD&&[p.x,p.y,p.z,p.ready].every(Number.isFinite)).map(p=>{
  const dx=p.x-player.x,dz=p.z-player.z,dy=p.y-player.y,targetFloor=Math.max(1,Math.min(3,Math.round(p.y/4.5)+1));
  const angle=Math.atan2(-dx,-dz)-(Number.isFinite(player.yaw)?player.yaw:0);
  return {id:p.id,x:p.x,y:p.y,z:p.z,floor:targetFloor,sameFloor:floor===targetFloor,distance:Math.hypot(dx,dy,dz),angle:Math.atan2(Math.sin(angle),Math.cos(angle))||0,available:p.ready<=elapsed,wait:Math.max(0,Math.ceil(p.ready-elapsed))};
 }).sort((a,b)=>Number(b.available)-Number(a.available)||a.distance-b.distance||a.id-b.id);
}
export function drawCargoMarkers(g,points,currentFloor,tx,tz){
 g.save();
 for(const p of points){
  const x=tx(p.x),z=tz(p.z),same=p.floor===currentFloor,color=p.available?(same?'#ffd34d':'#d2a555'):'#99949a';
  g.globalAlpha=same?1:.72;g.lineWidth=1.5;g.strokeStyle=color;g.fillStyle=p.available?'#f5b733':'#332c31';
  g.beginPath();g.rect(x-4,z-4,8,8);if(same&&p.available)g.fill();g.stroke();
  g.font='bold 9px system-ui';g.textAlign=x>135?'right':'left';g.textBaseline='middle';
  g.lineWidth=3;g.strokeStyle='#151014';const label=p.floor+'F'+(p.available?'':' · '+p.wait+'s'),lx=x+(x>135?-7:7);
  g.strokeText(label,lx,z-7);g.fillStyle=color;g.fillText(label,lx,z-7);
 }
 g.restore();
}
export function updateCargoGuide(root,points,carrying,active){
 root.hidden=!active;
 if(!active)return;
 const rows=Array.from(root.querySelectorAll('[data-cargo-row]'));
 const nearest=points.find(p=>p.available);
 root.querySelector('[data-cargo-heading]').textContent=carrying?'화물 운반 중 · 배송 구역 A–D':nearest?'가까운 택배 · 직선거리':'택배 재생성 대기';
 for(let i=0;i<rows.length;i++){
  const row=rows[i],p=points[i];row.hidden=!p;if(!p)continue;
  row.classList.toggle('nearest',p===nearest);row.classList.toggle('waiting',!p.available);
  row.querySelector('i').style.transform='rotate('+(-p.angle)+'rad)';
  row.querySelector('i').hidden=!p.available;
  row.querySelector('span').textContent=p.floor+'F · 택배 '+p.id;
  row.querySelector('b').textContent=p.available?Math.round(p.distance)+'m':p.wait+'초';
 }
}

export function updateWorldCargo(root,renderer,points,player,carrying,active,flashlight,shelters,purge){
 root.hidden=!active;if(!active)return;
 const candidates=carrying?[]:points.filter(p=>p.available).slice(0,5);
 const hide=flashlight||purge?shelters.filter(p=>Math.abs(p.y-Math.round(player.y/4.5)*4.5)<.1).map(p=>({...p,distance:Math.hypot(p.x-player.x,p.y-player.y,p.z-player.z),hide:true})).sort((a,b)=>a.distance-b.distance)[0]:null;
 if(hide)candidates.push(hide);
 const children=root.children;
 for(let i=0;i<children.length;i++){
  const el=children[i],p=candidates[i];el.hidden=!p;if(!p)continue;
  const clip=renderer.project([p.x,p.y+(p.hide?.85:1.05),p.z]);el.hidden=!clip||Math.abs(clip[0])>.94||Math.abs(clip[1])>.86;if(el.hidden)continue;
  el.classList.toggle('shelter',!!p.hide);el.style.left=(clip[0]+1)*50+'%';el.style.top=(1-clip[1])*50+'%';
  const label=p.hide?'은신처 · '+Math.round(p.distance)+'m':'◆ '+p.floor+'F 택배 '+p.id+' · '+Math.round(p.distance)+'m';if(el.textContent!==label)el.textContent=label;
 }
}
