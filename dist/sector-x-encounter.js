// Independent local boss encounter. No network or camera writes. Hit effects are consumed by the fixed-step movement controller.
// All attacks have explicit warning, active and recovery windows.
export const ATTACKS=Object.freeze([
 {id:1,name:'광역 충격파',warn:3.5,active:4.2,recover:4},
 {id:2,name:'강제 화물 검수',warn:4,active:2.8,recover:4},
 {id:3,name:'화물 폭격',warn:4,active:1.2,recover:4},
 {id:4,name:'수평 절단',warn:3.5,active:4,recover:3.5},
 {id:5,name:'비상 검수',warn:4.5,active:3,recover:4}
]);
const C=[-14,63],clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export const phaseFor=n=>n<20?-1:n<35?0:n<50?1:n<60?2:n<70?3:4;
export function newEncounter(){return {time:0,phase:-1,next:Infinity,attack:null,seq:0,hp:100,hits:0,combo:false,lastHit:'',finished:false,lastVisible:null,impact:null,death:null,contactCooldown:0,hitGrace:0};}
// One floor index for both rendering and player damage. Stair transitions
// are assigned to the nearest deck by foot height.
export const floorIndex=y=>Math.max(0,Math.min(2,Math.round(y/4.5)));
export const FLOOR_PATTERNS=Object.freeze([
 [{id:1,name:'지상 충격파'},{id:3,name:'지상 화물 분출'},{id:2,name:'바닥 가르기'}],
 [{id:4,name:'캣워크 절단'},{id:2,name:'중층 손 휘두르기'},{id:5,name:'중층 복도 압박'}],
 [{id:4,name:'상층 가르기'},{id:3,name:'상층 낙하 폭격'},{id:5,name:'상층 시선 압박'}]
]);
function targetOnFloor(p,f){
 if(f===0||floorIndex(p.y)===f)return {x:p.x,z:p.z};
 // Project cross-floor attacks onto the actual perimeter catwalk.
 const x=Math.max(-39,Math.min(11,p.x)),z=Math.max(29,Math.min(97,p.z));
 return [{x:-39,z},{x:11,z},{x,z:29},{x,z:97}].sort((a,b)=>Math.hypot(x-a.x,z-a.z)-Math.hypot(x-b.x,z-b.z))[0];
}
export function buildAttack(p,phase,seq,time,combo=false){
 const here=floorIndex(p.y),off=1+Math.floor(seq/3)%2;
 const chosen=combo?(here+1+seq%2)%3:seq%3===2?(here+off)%3:here;
 const multi=phase>=2&&seq%4===3&&!combo;
 const floors=multi?[here,(here+1)%3,...(phase===3?[(here+2)%3]:[])]:[chosen];
 const zones=floors.map((f,i)=>{
  const pool=FLOOR_PATTERNS[f],pat=pool[(Math.floor(seq/2)+i+(multi?f:0))%(phase>=2?3:2)],def=ATTACKS[pat.id-1],target=targetOnFloor(p,f),angle=Math.atan2(target.x-C[0],target.z-C[1]);
  return {...def,...pat,...target,floor:f*4.5,floorIndex:f,angle:[2,4].includes(pat.id)?angle-1.25:angle};
 });
 const first=zones[0];return {...first,zones,name:multi?(phase===3?'전층 동시 검수':'다층 동시 검수'):first.name,start:time,hit:false,progress:0,stage:'warn',warn:Math.max(...zones.map(z=>z.warn)),active:Math.max(...zones.map(z=>z.active)),recover:Math.max(...zones.map(z=>z.recover))};
}
function start(s,p,phase){s.attack=buildAttack(p,phase,s.seq++,s.time,s.combo);}
export function activeZone(a,p){return a?.zones?.find(z=>z.floorIndex===floorIndex(p.y))??(!a?.zones&&a&&floorIndex(a.floor??0)===floorIndex(p.y)?a:null);}
export function zoneProgress(a,z,progress){return clamp(progress*a.active/z.active);}

export function attackHit(a,p,oldProgress,progress){
 if(p.hidden||p.dead)return false;
 if(a.zones){const z=activeZone(a,p);if(!z||oldProgress*a.active>=z.active)return false;return attackHit(z,p,zoneProgress(a,z,oldProgress),zoneProgress(a,z,progress));}
 if(floorIndex(p.y)!==floorIndex(a.floor??0))return false;
 const dx=p.x-C[0],dz=p.z-C[1],r=Math.hypot(dx,dz),theta=Math.atan2(dx,dz);
 const f=floorIndex(p.y)*4.5,h=p.y-f;
 if(a.id===1){
  const lo=2+oldProgress*49,hi=2+progress*49;
  return r>=lo-1.05&&r<=hi+1.05&&(p.grounded===true||h<.58);
 }
 if(a.id===2||a.id===4){
  const before=a.angle+oldProgress*2.5,after=a.angle+progress*2.5;
  const crossed=Math.abs(wrap(theta-after))<.18||Math.abs(wrap(theta-before))<.18||wrap(theta-before)>=0&&wrap(theta-after)<=0&&wrap(theta-before)<.4;
  return crossed&&(a.id===2||((p.bodyHeight??1.7)+h>1.23&&h<1.55));
 }
 if(a.id===3)return Math.abs(p.y-a.floor)<2.1&&Math.min(Math.hypot(p.x-a.x,p.z-a.z),Math.hypot(p.x-a.x-5,p.z-a.z-3),Math.hypot(p.x-a.x+5,p.z-a.z+3))<2.9;
 return Math.abs(wrap(theta-a.angle))<.43;
}
// Bounded horizontal impulses and brief input modifiers; no teleports, camera writes or Y impulses.
export const attackDamage=(id,phase)=> (phase>=3?[40,30,45,40,35]:phase>=2?[35,25,40,35,30]:[30,20,35,30,25])[id-1]??0;
export function makeImpact(id,phase,p,a){
 const strong=phase>=2,scale=strong?1:.65;
 const specs={1:[strong?2.4:1.35,.42,.48,.85,.75,strong?.48:.30],2:[strong?1.7:1.0,.34,.48,1.05,.85,strong?.42:.26],3:[strong?2.25:1.5,.40,.50,.95,.75,strong?.52:.34],4:[strong?2.0:1.25,.36,.52,.85,.75,strong?.46:.30],5:[strong?1.8:1.1,.36,.55,1.25,1.1,strong?.44:.28]};
 const [distance,knockTime,slow,slowTime,sprintTime,staggerTime]=specs[id]??[0,0,0,0,0,0];
 let dx=p.x-C[0],dz=p.z-C[1],len=Math.hypot(dx,dz);
 if(id===3&&Number.isFinite(a.x)&&Number.isFinite(a.z)){const centers=[[a.x,a.z],[a.x+5,a.z+3],[a.x-5,a.z-3]].sort((v,w)=>Math.hypot(p.x-v[0],p.z-v[1])-Math.hypot(p.x-w[0],p.z-w[1]));dx=p.x-centers[0][0];dz=p.z-centers[0][1];len=Math.hypot(dx,dz);}
 if(id===4){[dx,dz]=[dz,-dx];}
 if(len<.001){dx=Math.sin(a.angle);dz=Math.cos(a.angle);len=1;}
 return {age:0,distance,knockTime,dx:dx/len,dz:dz/len,slow,slowTime,sprintTime,staggerTime,flash:.52,damage:attackDamage(id,phase),name:a.name};
}
export function tickImpact(s,dt,hidden=false){
 const e=s.impact;if(!e||s.hp<=0||hidden){if(hidden||s.hp<=0)s.impact=null;return null;}
 const from=e.age,to=from+dt;e.age=to;
 // Exact integral of a linear-decay impulse over each physics tick.
 const f=t=>{const q=e.knockTime?clamp(t/e.knockTime):1;return e.distance*(2*q-q*q);};
 const v=(f(to)-f(from))/Math.max(dt,1e-6);
 if(to>=Math.max(e.knockTime,e.slowTime,e.sprintTime,e.flash,e.staggerTime??0))s.impact=null;
 const staggered=from<(e.staggerTime??0);
 return {knockX:e.dx*v,knockZ:e.dz*v,speedScale:staggered?0:from<e.slowTime?1-e.slow:1,sprintBlocked:staggered||from<e.sprintTime,staggered};
}
function applyHit(s,hit){
 if(s.hp<=0||s.finished)return false;
 s.hp=Math.max(0,s.hp-hit.damage);s.hits++;s.lastHit=hit.name;s.hitGrace=Math.max(.35,(hit.staggerTime??0)+.25);
 if(s.hp===0){s.death={cause:hit.name,time:s.time,hits:s.hits};s.attack=null;s.impact=null;}else s.impact=hit;
 return true;
}
export function stepBodyContact(s,dt,p,touching,delivered,enabled=true){
 s.contactCooldown=Math.max(0,s.contactCooldown-dt);s.hitGrace=Math.max(0,s.hitGrace-dt);
 const phase=phaseFor(delivered);
 if(!enabled||!touching||p.hidden||p.dead||s.hp<=0||s.finished||phase<0||phase>=4||s.contactCooldown>0||s.hitGrace>0)return false;
 const hit={...makeImpact(1,phase,p,{angle:0,name:'보스 몸체 접촉'}),damage:phase>=3?20:phase>=2?15:10,distance:phase>=2?1.35:.85,knockTime:.32,slow:.30,slowTime:.50,sprintTime:.45,staggerTime:phase>=2?.25:.16};
 s.contactCooldown=1.25;return applyHit(s,hit);
}
export function stepEncounter(s,dt,p,delivered){
 const phase=phaseFor(delivered);if(phase<0||s.finished||s.hp<=0)return s;
 s.time+=clamp(dt,0,.05);
 if(!p.hidden&&!p.dead)s.lastVisible={x:p.x,y:p.y,z:p.z};
 if(phase===4){s.finished=true;s.attack=null;s.impact=null;return s;}
 if(phase!==s.phase){s.phase=phase;if(!Number.isFinite(s.next))s.next=s.time+8;else if(!s.attack)s.next=Math.min(s.next,s.time+4);}
 if(s.hp<=0)return s;
 if(!s.attack&&s.time>=s.next){
  start(s,s.lastVisible??{x:-14,y:0,z:83},phase);
 }
 const a=s.attack;if(!a)return s;
 const age=s.time-a.start,old=a.progress;
 if(age<a.warn){a.stage='warn';a.progress=0;a.warningProgress=clamp(age/a.warn);}
 else if(age<a.warn+a.active){
  a.stage='active';a.warningProgress=1;a.progress=clamp((age-a.warn)/a.active);
  if(!a.hit&&attackHit(a,p,old,a.progress)){a.hit=true;const z=activeZone(a,p);if(z&&s.hitGrace<=0)applyHit(s,makeImpact(z.id,phase,p,{...z,name:(z.floorIndex+1)+'F '+z.name}));}
 }else{
  a.stage='recover';a.progress=1;a.recoveryProgress=clamp((age-a.warn-a.active)/a.recover);
  if(age>=a.warn+a.active+a.recover){
   s.attack=null;
   if(phase===3&&!s.combo){s.combo=true;s.next=s.time+1.5;}
   else{s.combo=false;s.next=s.time+[19,13,8,5][phase];}
  }
 }
 return s;
}
// All three floors carry an overlay. Non-target floors show a muted
// informational projection, never the red damaging marker.
export function attackVisual(s){
 const a=s.attack;if(!a||a.stage==='recover'||s.hp<=0||s.finished)return null;
 const zones=a.zones??[a],info=[],target=[];
 for(let f=0;f<3;f++){
  const actual=zones.find(z=>floorIndex(z.floor)===f),z=actual??zones[0];
  const elapsed=a.progress*a.active,live=!!actual&&(a.stage==='warn'||elapsed<z.active);
  const stage=live?(a.stage==='active'?2:1):3;
  info.push(z.id,stage,live&&a.stage==='active'?zoneProgress(a,z,a.progress):0,z.angle);
  target.push(z.x,f*4.5,z.z,0);
 }
 return {info,target};
}
// Tips are derived from the exact damage rule, not the animation name.
export const ATTACK_LABELS=Object.freeze({1:'충격파 · 점프',2:'휩쓸기 · 범위 이탈',3:'낙하 · 원 밖으로',4:'절단 · 앉기',5:'검수 · 부채꼴 이탈'});
export const DODGE_TIPS=Object.freeze({
 1:'충격파가 발밑을 지나기 직전 Space로 점프하거나 은신하세요.',
 2:'황색 부채꼴 범위 밖으로 달리거나 은신하세요. 앉기만 해서는 피할 수 없습니다.',
 3:'표시된 세 원 밖으로 이동하세요. 낙하가 끝날 때까지 다시 들어가지 마세요.',
 4:'C로 몸을 낮춰 절단선을 피하세요. 또는 황색 범위 밖으로 이동하세요.',
 5:'부채꼴 위험 구역의 옆으로 벗어나거나 은신하세요.'
});
export function dodgeTip(s,f){
 const a=s.attack;if(!a||a.stage==='recover'||s.hp<=0||s.finished)return null;
 const z=(a.zones??[a]).find(z=>floorIndex(z.floor)===f);
 if(!z||a.stage==='active'&&a.progress*a.active>=z.active)return {safe:true,name:'현재 층 스킬 피해 없음',text:'다른 층 공격 중입니다. 몸체 접촉에는 주의하세요.',active:false};
 return {safe:false,id:z.id,label:ATTACK_LABELS[z.id],name:z.name,text:DODGE_TIPS[z.id],active:a.stage==='active',remaining:Math.max(0,a.warn-(s.time-a.start))};
}
export function floorWarning(s,f){
 const a=s.attack;if(!a||a.stage==='recover'||s.hp<=0||s.finished)return {danger:false,text:'대기'};
 const z=(a.zones??[a]).find(z=>floorIndex(z.floor)===f);
 if(!z||a.stage==='active'&&a.progress*a.active>=z.active)return {danger:false,text:'안전 · 타층 공격'};
 return {danger:true,active:a.stage==='active',text:z.name+(a.stage==='warn'?' · '+Math.max(0,a.warn-(s.time-a.start)).toFixed(1)+'초':' · 공격 중')};
}
export function fallingCargo(s){
 const a=s.attack;if(!a||s.hp<=0||a.stage==='recover')return [];
 const age=s.time-a.start;if(age<a.warn-1.05||age>a.warn+.25)return [];
 const t=clamp((age-(a.warn-1.05))/1.05),height=9*(1-t*t);
 return (a.zones??[a]).filter(z=>z.id===3).flatMap(z=>[[0,0],[5,3],[-5,-3]].map(([dx,dz],i)=>({x:z.x+dx,y:z.floor+.75+height,z:z.z+dz,yaw:i*.7+t*.3})));
}
