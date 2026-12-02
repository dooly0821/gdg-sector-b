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
function start(s,p,id){
 const def=ATTACKS[id-1],a=Math.atan2(p.x-C[0],p.z-C[1]);
 const sweep=(id===2||id===4)?a-1.25:a;
 s.attack={...def,start:s.time,angle:sweep,x:p.x,z:p.z,floor:Math.max(0,Math.min(9,Math.round(p.y/4.5)*4.5)),hit:false,progress:0,stage:'warn'};
}
export function attackHit(a,p,oldProgress,progress){
 if(p.hidden||p.dead)return false;
 const dx=p.x-C[0],dz=p.z-C[1],r=Math.hypot(dx,dz),theta=Math.atan2(dx,dz);
 const f=Math.max(0,Math.min(9,Math.round(p.y/4.5)*4.5)),h=p.y-f;
 if(a.id===1){
  const lo=2+oldProgress*49,hi=2+progress*49;
  return r>=lo-1.05&&r<=hi+1.05&&h<.58;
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
 const specs={1:[strong?2:.8,.38,.15,.7,0],2:[strong?1.25:.65,.32,strong?.30:.15,strong?1.2:.7,0],3:[strong?1.8:1.0,.36,strong?.30:.15,.5,0],4:[strong?1.65:.85,.35,.25,.30,0],5:[strong?1.5:.75,.34,strong?.30:.15,strong?1.2:.7,strong?.8:0]};
 const [distance,knockTime,slow,slowTime,sprintTime]=specs[id]??[0,0,0,0,0];
 let dx=p.x-C[0],dz=p.z-C[1],len=Math.hypot(dx,dz);
 if(id===3&&Number.isFinite(a.x)&&Number.isFinite(a.z)){const centers=[[a.x,a.z],[a.x+5,a.z+3],[a.x-5,a.z-3]].sort((v,w)=>Math.hypot(p.x-v[0],p.z-v[1])-Math.hypot(p.x-w[0],p.z-w[1]));dx=p.x-centers[0][0];dz=p.z-centers[0][1];len=Math.hypot(dx,dz);}
 if(id===4){[dx,dz]=[dz,-dx];}
 if(len<.001){dx=Math.sin(a.angle);dz=Math.cos(a.angle);len=1;}
 return {age:0,distance,knockTime,dx:dx/len,dz:dz/len,slow:slow*(id===1||id===4?scale:1),slowTime,sprintTime,flash:.23,damage:attackDamage(id,phase),name:a.name};
}
export function tickImpact(s,dt,hidden=false){
 const e=s.impact;if(!e||s.hp<=0||hidden){if(hidden||s.hp<=0)s.impact=null;return null;}
 const from=e.age,to=from+dt;e.age=to;
 // Exact integral of a linear-decay impulse over each physics tick.
 const f=t=>{const q=e.knockTime?clamp(t/e.knockTime):1;return e.distance*(2*q-q*q);};
 const v=(f(to)-f(from))/Math.max(dt,1e-6);
 if(to>=Math.max(e.knockTime,e.slowTime,e.sprintTime,e.flash))s.impact=null;
 return {knockX:e.dx*v,knockZ:e.dz*v,speedScale:from<e.slowTime?1-e.slow:1,sprintBlocked:from<e.sprintTime};
}
function applyHit(s,hit){
 if(s.hp<=0||s.finished)return false;
 s.hp=Math.max(0,s.hp-hit.damage);s.hits++;s.lastHit=hit.name;s.hitGrace=.35;
 if(s.hp===0){s.death={cause:hit.name,time:s.time,hits:s.hits};s.attack=null;s.impact=null;}else s.impact=hit;
 return true;
}
export function stepBodyContact(s,dt,p,touching,delivered,enabled=true){
 s.contactCooldown=Math.max(0,s.contactCooldown-dt);s.hitGrace=Math.max(0,s.hitGrace-dt);
 const phase=phaseFor(delivered);
 if(!enabled||!touching||p.hidden||p.dead||s.hp<=0||s.finished||phase<0||phase>=4||s.contactCooldown>0||s.hitGrace>0)return false;
 const hit={...makeImpact(1,phase,p,{angle:0,name:'보스 몸체 접촉'}),damage:phase>=3?20:phase>=2?15:10,distance:phase>=2?1.1:.65,knockTime:.30,slow:.12,slowTime:.35};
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
  const pool=phase===0?[1,2,3]:phase===1?[1,2,3,4]:[1,2,3,4,5];
  start(s,s.lastVisible??{x:-14,y:0,z:83},pool[s.seq++%pool.length]);
 }
 const a=s.attack;if(!a)return s;
 const age=s.time-a.start,old=a.progress;
 if(age<a.warn){a.stage='warn';a.progress=0;a.warningProgress=clamp(age/a.warn);}
 else if(age<a.warn+a.active){
  a.stage='active';a.warningProgress=1;a.progress=clamp((age-a.warn)/a.active);
  if(!a.hit&&attackHit(a,p,old,a.progress)){a.hit=true;if(s.hitGrace<=0)applyHit(s,makeImpact(a.id,phase,p,a));}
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
export function attackVisual(s){
 const a=s.attack;if(!a||a.stage==='recover'||s.hp<=0||s.finished)return null;
 return {info:[a.id,a.stage==='active'?2:1,a.progress,a.angle],target:[a.x,a.floor,a.z,0]};
}

// Purely visual falling freight; same locked target as the hit test. Three
// instances, no colliders or rigid-body state. Begins during final warning second.
export function fallingCargo(s){
 const a=s.attack;if(!a||a.id!==3||s.hp<=0||a.stage==='recover')return [];
 const age=s.time-a.start;if(age<a.warn-1.05||age>a.warn+.25)return [];
 const t=clamp((age-(a.warn-1.05))/1.05),height=9*(1-t*t);
 return [[0,0],[5,3],[-5,-3]].map(([dx,dz],i)=>({x:a.x+dx,y:a.floor+.75+height,z:a.z+dz,yaw:i*.7+t*.3}));
}
