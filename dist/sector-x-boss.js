// Sector X only. Six meshes from the approved 14m GLB, rendered in the
// existing WebGL pass. Cosmetic motion, never a player collider or camera input.
import {basis,multiply} from './world.js';
import {buildBodyCells} from './sector-x-body.js';
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,v)=>{const x=clamp((v-a)/(b-a));return x*x*(3-2*x);};
const angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const trs=(p,a=[0,0,0])=>new Float32Array([...basis(...a).flatMap(v=>[...v,0]),...p,1]);
const pivot=(p,a,t=[0,0,0])=>multiply(trs(p.map((v,i)=>v+t[i]),a),trs(p.map(v=>-v)));
export const BOSS_ASSET='./assets/characters/1차 보스.glb';
export const BOSS_SECOND_ASSET='./assets/characters/2차 보스.glb';
export const BOSS_CENTER=Object.freeze([-14,.08,63]);
export function decodeBoss(data,form=1){
 const d=new DataView(data);
 if(d.byteLength<20||d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==d.byteLength)throw Error('Invalid GLB');
 let j,bin;
 for(let o=12;o+8<=d.byteLength;){const n=d.getUint32(o,true),k=d.getUint32(o+4,true);o+=8;if(o+n>d.byteLength)throw Error('Truncated GLB');if(k===0x4e4f534a)j=JSON.parse(new TextDecoder().decode(new Uint8Array(data,o,n)));if(k===0x004e4942)bin=o;o+=n;}
 if(!j||bin===undefined||j.skins?.length||(form===1?(j.meshes?.length!==6||j.nodes?.length!==7):(j.meshes?.length!==1||j.nodes?.length!==2)))throw Error('Unexpected boss GLB structure');
 const read=i=>{const a=j.accessors[i],v=j.bufferViews[a.bufferView],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],T={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType];if(!n||!T||v.byteStride||a.sparse)throw Error('Unsupported accessor');return new T(data,bin+(v.byteOffset??0)+(a.byteOffset??0),a.count*n);};
 const image=i=>{if(i==null)return null;const im=j.images[j.textures[i].source],v=j.bufferViews[im.bufferView];return new Blob([new Uint8Array(data,bin+(v.byteOffset??0),v.byteLength)],{type:im.mimeType});};
 const parts=j.meshes.map((m,i)=>{
  const p=m.primitives[0],a=p.attributes,positions=new Float32Array(read(a.POSITION)),indices=read(p.indices),uv=read(a.TEXCOORD_0),n=positions.length/3;
  if(indices.length%3||uv.length!==n*2||!indices.every(v=>v<n)||!positions.every(Number.isFinite))throw Error('Invalid boss geometry');
  const normals=a.NORMAL!=null?new Float32Array(read(a.NORMAL)):new Float32Array(positions.length);
  if(a.NORMAL==null){
   for(let k=0;k<indices.length;k+=3){const ia=indices[k]*3,ib=indices[k+1]*3,ic=indices[k+2]*3,ux=positions[ib]-positions[ia],uy=positions[ib+1]-positions[ia+1],uz=positions[ib+2]-positions[ia+2],vx=positions[ic]-positions[ia],vy=positions[ic+1]-positions[ia+1],vz=positions[ic+2]-positions[ia+2],nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;for(const q of [ia,ib,ic]){normals[q]+=nx;normals[q+1]+=ny;normals[q+2]+=nz;}}
   for(let k=0;k<normals.length;k+=3){const len=Math.hypot(normals[k],normals[k+1],normals[k+2])||1;for(let q=0;q<3;q++)normals[k+q]/=len;}
  }
  const mat=j.materials[p.material].pbrMetallicRoughness??{},factor=mat.baseColorFactor??[1,1,1,1],c=a.COLOR_0==null?null:read(a.COLOR_0),colors=new Float32Array(n*4),joints=new Uint8Array(n*4),weights=new Float32Array(n*4);
  const cn=c?c.length/n:0,scale=c instanceof Uint8Array?255:c instanceof Uint16Array?65535:1;
  for(let k=0;k<n;k++){
   const x=positions[k*3],y=positions[k*3+1],z=positions[k*3+2],o=k*4;
   for(let q=0;q<4;q++)colors[o+q]=(c&&q<cn?c[k*cn+q]/scale:1)*factor[q];
   // Smooth spatial proxy rig for original fused body. Face, eyes, teeth,
   // streaks and crown share head matrix, avoiding detached facial features.
   if(form===2){
    // The fused 29m model includes a broad plinth. Narrow X/Z only and retain
    // the original UVs and exact height; its plinth and lower limbs stay anchored.
    const head=smooth(6.6,12.8,z)*smooth(8.2,15.0,y)*(1-smooth(3.4,10.0,Math.abs(x-2.5)));
    const upper=smooth(4.5,15,y)*(1-head);
    // Keep the fused plinth fixed. Weight arm extremities independently of torso height.
    const arm=(1-head)*smooth(5.7,11.2,Math.abs(x-1.5))*smooth(4.9,6.8,y)*.98;
    const trunk=upper*(1-arm/(Math.max(.0001,1-head)));
    joints.set([0,1,2,x<1.5?3:4],o);weights.set([Math.max(0,1-head-trunk-arm),trunk,head,arm],o);
    positions[k*3]*=.80;positions[k*3+2]*=.80;
    const nx=normals[k*3]/.80,ny=normals[k*3+1],nz=normals[k*3+2]/.80,len=Math.hypot(nx,ny,nz)||1;
    normals.set([nx/len,ny/len,nz/len],k*3);
   }else if(i===0){
    const head=smooth(4.6,6.8,z)*smooth(5.3,7.3,y)*(1-smooth(2.3,4.5,Math.abs(x-.8)));
    const upper=smooth(3.3,8.5,y)*(1-head);
    const arm=(1-head)*smooth(4.0,7.5,Math.abs(x-.5))*smooth(-4.2,-.5,z)*.98;
    const trunk=upper*(1-arm/Math.max(.0001,1-head));
    joints.set([0,1,2,x<.5?3:4],o);weights.set([Math.max(0,1-head-trunk-arm),trunk,head,arm],o);
   }else{joints.set([2,0,0,0],o);weights.set([1,0,0,0],o);}
  }
  return {positions,indices,uv,normals,colors,joints,weights,base:image(mat.baseColorTexture?.index),mr:image(mat.metallicRoughnessTexture?.index),rough:mat.roughnessFactor??1,metal:mat.metallicFactor??0,emissive:image(j.materials[p.material].emissiveTexture?.index),emit:form===1&&i===2?.65:0,repeat:form===1&&i===0,doubleSided:!!j.materials[p.material].doubleSided};
 });
 const box=j.accessors[j.meshes[0].primitives[0].attributes.POSITION];
 if(Math.abs(box.max[1]-(form===2?29:14))>.1||Math.abs(box.min[1])>.1)throw Error('Unexpected boss scale');
 return parts;
}
// One-time seam-welded vertex colors reconstructed from the approved atlas.
export async function stabilizeAwakenedColors(p){
 if(!p.base)return;
 const image=await createImageBitmap(p.base),w=image.width,h=image.height;
 const c=document.createElement('canvas');c.width=w;c.height=h;
 const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(image,0,0);image.close();
 const pixels=g.getImageData(0,0,w,h).data,colors=p.colors,groups=new Map(),n=p.positions.length/3;
 for(let i=0;i<n;i++){
  const x=Math.min(w-2,Math.max(1,Math.floor(p.uv[i*2]*w))),y=Math.min(h-2,Math.max(1,Math.floor(p.uv[i*2+1]*h)));
  const key=[p.positions[i*3],p.positions[i*3+1],p.positions[i*3+2]].map(v=>Math.round(v*100000)).join(':');
  let group=groups.get(key);if(!group){group={sum:[0,0,0],ids:[]};groups.set(key,group);}
  for(let k=0;k<3;k++){let sum=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)sum+=pixels[((y+dy)*w+x+dx)*4+k];group.sum[k]+=sum/(9*255);}
  group.ids.push(i);
 }
 for(const group of groups.values())for(const i of group.ids)for(let k=0;k<3;k++)colors[i*4+k]=group.sum[k]/group.ids.length;
 c.width=c.height=1;
}
async function texture(gl,blob,color,repeat=false,limit=2048,atlasLevels=null){
 const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
 if(blob){const b=await createImageBitmap(blob);let src=b;if(Math.max(b.width,b.height)>limit){const c=document.createElement('canvas'),s=limit/Math.max(b.width,b.height);c.width=Math.round(b.width*s);c.height=Math.round(b.height*s);c.getContext('2d').drawImage(b,0,0,c.width,c.height);src=c;}gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);b.close();}
 else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(color));
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);
 // The awakened asset is a 200x200 per-face atlas (16px cells at 3200px).
 // Deep mip levels mix unrelated surfaces; preserve original pixel alignment.
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,atlasLevels===0?gl.LINEAR:gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 if(atlasLevels!==null)gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAX_LEVEL,atlasLevels);
 if(atlasLevels!==0)gl.generateMipmap(gl.TEXTURE_2D);return t;
}
// Distinct attack silhouettes with staged windup, strike and recovery.
export function armPose(attack,t,form=1){
 const k=form===2?1.30:1.10,phase=attack?.stage,progress=clamp(attack?.progress??0),w=phase==='warn'?smooth(0,1,attack.warningProgress??0):0;
 const hit=phase==='active'?Math.max(Math.exp(-progress*12),Math.sin(Math.PI*progress)):0,r=phase==='recover'?Math.max(0,1-(attack.recoveryProgress??0)):0;
 const prep=phase==='active'?1-progress:phase==='warn'?w:0;
 const idle=.028*Math.sin(t*1.8),a=attack?.id??0;
 let l=[idle,0,.025],rr=[-idle,0,-.025];
 if(!attack){const q=(Math.sin(t*1.45)+1)*.5,reach=Math.pow(q,3),side=Math.sin(t*.72)>0?1:-1;l=[-.10-.48*reach*(side>0?1:.30),.12*reach,-.11-.18*reach];rr=[-.10-.48*reach*(side<0?1:.30),-.12*reach,.11+.18*reach];}
 if(a===1){l=[-.90*prep+.48*hit,0,-.44*prep+.18*hit];rr=[-.90*prep+.48*hit,0,.44*prep-.18*hit];}
 if(a===2){l=[-.55*prep-.42*hit,-.64*hit,-.30*prep];rr=[-.25*prep+.28*hit,.40*hit,.14];}
 if(a===3){l=[-.90*prep+.42*hit,-.24*hit,-.38*prep];rr=[-.74*prep+.45*hit,.25*hit,.30*prep];}
 if(a===4){l=[-.22*prep,-.55*prep+.82*hit,-.42*hit];rr=[-.30*prep,.43*prep-.82*hit,.42*hit];}
 if(a===6){l=[-1.08*prep+.82*hit,-.25*prep,-.58*prep];rr=[-1.08*prep+.82*hit,.25*prep,.58*prep];}
 if(a===7){l=[-.7*prep-.25*hit,.72*hit,-.38*prep];rr=[-.7*prep-.25*hit,-.72*hit,.38*prep];}
 if(a===5){l=[-.48*prep-.48*hit,-.34*hit,-.25*hit];rr=[-.48*prep-.48*hit,.34*hit,.25*hit];}
 if(phase==='recover'){l=[.035*r,0,-.045*r];rr=[.035*r,0,.045*r];}
 return {left:l.map(v=>v*k),right:rr.map(v=>v*k)};
}
function smoothArmPose(s,attack,dt,form){
 const target=armPose(attack,s.t,form),rate=attack?.stage==='active'?22:9;
 if(!attack||attack.stage==='recover'){const q=s.reach??0;target.left[0]-=.36*q;target.right[0]-=.36*q;target.left[2]-=.16*q;target.right[2]+=.16*q;}
 s.arms??={left:[0,0,.025],right:[0,0,-.025]};
 for(const side of ['left','right'])for(let i=0;i<3;i++)s.arms[side][i]+=(target[side][i]-s.arms[side][i])*Math.min(1,rate*dt);
 return s.arms;
}
// A rooted boss tracks the player with torso and face, not whole-body navigation.
// Surprise lunge: hold a stare, snap toward target, track briefly, recoil.
export function threatReach(s,dt,target,attack,form){
 const distance=target?Math.hypot(target.x-BOSS_CENTER[0],target.z-BOSS_CENTER[2]):Infinity;
 const limit=53,near=target&&distance<limit?1:0;
 const allowed=!!target&&distance<limit&&(!attack||attack.stage==='recover'||attack.stage==='warn'&&(attack.warningProgress??0)<.38);
 s.threatNext??=s.t+1.4;
 if(!allowed){s.threatStart=null;s.threatNext=Math.max(s.threatNext,s.t+.16);s.reach=Math.max(0,(s.reach??0)-dt*4);return s.reach;}
 if(s.threatStart==null&&s.t>=s.threatNext){s.threatStart=s.t;s.threatNext=s.t+7;s.threatCount=(s.threatCount??0)+1;}
 let desired=0;
 if(s.threatStart!=null){
  const age=s.t-s.threatStart,hold=form===2?.18:.24,snap=form===2?.13:.17;
  if(age<hold)desired=.035;
  else if(age<hold+snap)desired=smooth(0,snap,age-hold);
  else if(age<hold+snap+.64)desired=1;
  else if(age<hold+snap+1.08)desired=1-smooth(0,.44,age-hold-snap-.64);
  else{s.threatStart=null;s.threatNext=Math.max(s.threatNext,s.t+.2);}
 }
 s.reach=desired*near;return s.reach;
}
// Eye anchor points measured from the original GLBs (form 2 X/Z scaled .8).
export const EYE_ANCHORS=Object.freeze({1:[[.09,9.75,8.36],[1.51,9.75,8.36]],2:[[-.373,19.24,10.39],[2.068,19.11,10.41]]});
const point=(m,p)=>[m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12],m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13],m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14]];
export function bossEyePoints(s,form){
 if(!s?.root||!s.bones)return [];
 const m=multiply(s.root,s.bones.subarray(32,48));return EYE_ANCHORS[form].map(p=>point(m,p));
}
// Cosmetic reach, not a teleport of the player or the collision root.
// Move the eye midpoint to a standoff in front of the tracked player.
// The huge fused second head has a larger safe standoff.
function closeFace(s,head,target,reach,form){
 if(!target||reach<=0)return head;
 const anchors=EYE_ANCHORS[form],mid=anchors[0].map((v,i)=>(v+anchors[1][i])*.5);
 const current=point(multiply(s.root,head),mid);
 const dx=target.x-BOSS_CENTER[0],dz=target.z-BOSS_CENTER[2],len=Math.hypot(dx,dz)||1;
 const gap=Math.min(form===2?3.4:2.2,Math.max(.65,len*.55));
 const goal=[target.x-dx/len*gap,target.y+(target.bodyHeight??1.7)-.12,target.z-dz/len*gap];
 const world=goal.map((v,i)=>(v-current[i])*reach),r=s.root;
 const size=Math.hypot(r[0],r[1],r[2])||1;
 const local=[(r[0]*world[0]+r[1]*world[1]+r[2]*world[2])/(size*size),(r[4]*world[0]+r[5]*world[1]+r[6]*world[2])/(size*size),(r[8]*world[0]+r[9]*world[1]+r[10]*world[2])/(size*size)];
 const mag=Math.hypot(...local),limit=form===2?46:44,k=Math.min(1,limit/Math.max(.001,mag));
 const out=new Float32Array(head);for(let i=0;i<3;i++)out[12+i]+=local[i]*k;return out;
}
function finishPose(s,bones,head,target,reach,form){
 s.contactBones=bones;const visual=new Float32Array(bones);
 visual.set(closeFace(s,head,target,reach,form),32);s.bones=visual;
}
export function newBossMotion(){return {active:false,t:0,yaw:0,headYaw:0,pitch:0,gesture:'dormant',gestureAge:0,wait:2.5,target:null,anger:0,lean:0,roll:0,root:null,bones:null};}
export function awakenBoss(s){if(s.active)return;s.active=true;s.t=0;s.gesture='emerge';s.gestureAge=0;s.wait=3;}
export function updateBossMotion(s,dt,players,delivered=20,attack=null){
 if(!s.active)return s;dt=clamp(dt,0,.05);s.t+=dt;s.gestureAge+=dt;s.anger=delivered>=60?3:delivered>=50?2:delivered>=35?1:0;
 const candidates=players.filter(p=>!p.hidden&&!p.dead&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z));
 const target=candidates.sort((a,b)=>Math.hypot(a.x+14,a.z-63)-Math.hypot(b.x+14,b.z-63))[0];
 let distance=Infinity,desired=s.yaw,local=0,aimPitch=0;
 if(target){distance=Math.hypot(target.x+14,target.z-63);desired=Math.atan2(target.x+14,target.z-63);s.target=target.id??'local';}
 else{desired=s.yaw+Math.sin(s.t*.32)*.20;s.target=null;}
 const emergence=smooth(0,5.5,s.t);
 if(s.gesture==='emerge'&&s.t>=6){s.gesture='stare';s.gestureAge=0;}
 if(s.gesture!=='emerge'){
  const lengths={stare:2.8,lean:2.4,twist:1.5,roar:2.8,idle:1.8};
  if(s.gestureAge>=(lengths[s.gesture]??2)){
   s.gestureAge=0;
   if(s.gesture==='stare')s.gesture=distance<19&&distance>9?'lean':'twist';
   else if(s.gesture==='lean'||s.gesture==='twist')s.gesture='roar';
   else if(s.gesture==='roar')s.gesture='idle';
   else s.gesture=target?'stare':'idle';
  }
 }
 if(attack&&attack.stage!=='recover')desired=attack.angle+(attack.id===2||attack.id===4?2.5*attack.progress:0);
 const yawSpeed=attack?.stage==='active'?1.9:s.gesture==='twist'?2.0:1.65+.12*s.anger;
 s.yaw+=clamp(angle(s.yaw,desired),-yawSpeed*dt,yawSpeed*dt);
 if(target){
  const hx=-14+Math.cos(s.yaw)*.8+Math.sin(s.yaw)*7.5,hz=63-Math.sin(s.yaw)*.8+Math.cos(s.yaw)*7.5;
  local=clamp(angle(s.yaw,Math.atan2(target.x-hx,target.z-hz)),-.40,.40);
  aimPitch=clamp(Math.atan2(9-(target.y+1.45),Math.max(2,Math.hypot(target.x-hx,target.z-hz))),-.30,.40);
 }
 const pulse=(d)=>Math.sin(Math.PI*clamp(s.gestureAge/d))**2;
 const wind=attack?.stage==='warn'?Math.sin(Math.PI*.5*(attack.warningProgress??0)):0, strike=attack?.stage==='active'?Math.sin(Math.PI*attack.progress):0;
 const lean=attack?(.35*wind+(attack.id===1||attack.id===3?1.9:1.15)*strike):s.gesture==='lean'?pulse(2.4)*.85:0,roll=attack?(.13*wind+(attack.id===4?.48:.24)*strike):s.gesture==='twist'?pulse(1.5)*.31:Math.sin(s.t*.44)*.025;
 const roar=s.gesture==='roar'?pulse(2.8):0;
 const approach=(a,b,k)=>a+(b-a)*Math.min(1,k*dt);
 s.headYaw=approach(s.headYaw,local,s.gesture==='twist'?9:3.4);
 s.pitch=approach(s.pitch,aimPitch-roar*.22-.25*wind+.35*strike,3.2);
 s.lean=approach(s.lean,lean,4);s.roll=approach(s.roll,roll,5);
 const reach=threatReach(s,dt,emergence>.98?target:null,attack,1);
 if(reach>.45&&target){s.headYaw=approach(s.headYaw,local,13);s.pitch=approach(s.pitch,aimPitch,12);}
 s.root=trs([BOSS_CENTER[0],BOSS_CENTER[1]-(1-emergence)*14,BOSS_CENTER[2]],[0,s.yaw,0]);
 const torso=pivot([0,4.8,0],[.018*Math.sin(s.t*1.6)+s.lean*.12+.24*reach,0,0],[0,.045*Math.sin(s.t*1.6),.85*reach]);
 const head=multiply(torso,pivot([.8,7.8,6.5],[s.pitch*.70+.30*reach,s.headYaw,s.roll],[Math.sin(s.headYaw)*reach*.9,-s.lean*.30-1.15*reach,s.lean*.65+3.1*reach]));
 const a=smoothArmPose(s,attack,dt,1),left=multiply(torso,pivot([-5.9,10.3,0],a.left)),right=multiply(torso,pivot([6.1,10.5,0],a.right));
 const bones=new Float32Array(15*16);for(let i=0;i<15;i++)bones.set(i===1?torso:i===2?head:i===3?left:i===4?right:trs([0,0,0]),i*16);
 finishPose(s,bones,head,target,reach,1);return s;
}
export const EVOLUTION_SECONDS=8;
export function newEvolution(){return {stage:1,age:0,active:false,completed:false};}
export function stepEvolution(e,dt,delivered,ready){
 if(e.stage===1&&delivered>=50&&ready){e.stage=2;e.active=true;e.age=0;}
 if(e.active){e.age=Math.min(EVOLUTION_SECONDS,e.age+clamp(dt,0,.05));if(e.age>=EVOLUTION_SECONDS){e.active=false;e.completed=true;}}
 const first=e.stage===1||e.active&&e.age<1.25;
 return {first,opacity:e.stage===1||e.completed?1:first?1-smooth(.15,1.25,e.age):1,scale:e.stage===1||e.completed?1:.80+.20*smooth(1.25,EVOLUTION_SECONDS,e.age)};
}
export function updateAwakenedMotion(s,dt,players,delivered=50,attack=null,growth=1,evolving=false){
 if(!s.active)return s;dt=clamp(dt,0,.05);s.t+=dt;s.anger=delivered>=60?3:2;
 const visible=players.filter(p=>!p.hidden&&!p.dead&&[p.x,p.y,p.z].every(Number.isFinite));
 // Lock a target briefly, then deliberately switch between visible players.
 // Motion is deterministic for a given clock and ordered player list.
 const beat=Math.floor(s.t/.73),sub=s.t/.73-beat;
 if(beat!==s.beat||!visible.some(p=>p.id===s.target)){
  const ordered=visible.slice().sort((a,b)=>String(a.id??'').localeCompare(String(b.id??'')));
  s.target=ordered.length?(ordered[(beat+Math.floor(beat/3))%ordered.length].id??'local'):null;s.beat=beat;
 }
 const p=visible.find(p=>(p.id??'local')===s.target),aim=p?Math.atan2(p.x+14,p.z-63):s.yaw;
 const desired=attack&&attack.stage!=='recover'?attack.angle+([2,4].includes(attack.id)?2.5*attack.progress:0):aim;
 const turn=attack?.stage==='active'?1.65:1.85+.12*s.anger;s.yaw+=clamp(angle(s.yaw,desired),-turn*dt,turn*dt);
 const wind=attack?.stage==='warn'?smooth(0,1,attack.warningProgress??0):0;
 const strike=attack?.stage==='active'?Math.sin(Math.PI*attack.progress):0;
 const snap=beat%4===0?-.22:beat%4===1?.17:beat%4===2?-.09:.12;
 const targetYaw=p?clamp(angle(s.yaw,aim),-.42,.42):0;
 const targetPitch=p?clamp(Math.atan2(18-(p.y+1.45),Math.max(3,Math.hypot(p.x+14,p.z-63))),.05,.46):.12;
 const follow=(a,b,k)=>a+(b-a)*Math.min(1,k*dt);
 s.headYaw=follow(s.headYaw,clamp(targetYaw+(p?snap*.5:0),-.46,.46),sub<.24?22:4);
 s.pitch=follow(s.pitch,targetPitch-.14*wind+.15*strike,sub<.24?18:4);
 s.roll=follow(s.roll,(p?snap:0)+.10*strike,sub<.24?22:4);
 s.lean=follow(s.lean,(evolving?.12*Math.sin(s.t*3):0)+.12*wind+.22*strike,8);
 const reach=threatReach(s,dt,evolving?null:p,attack,2);
 if(reach>.45&&p){s.headYaw=follow(s.headYaw,targetYaw,16);s.pitch=follow(s.pitch,targetPitch,14);}
 s.gesture=evolving?'2차 각성':attack?.stage==='warn'?'공격 준비':attack?.stage==='active'?'격노 공격':p?(reach>.48?'고개 들이밀기':'불규칙 응시'):'수색';
 // Root is uniformly scaled during the transition; no camera/physics writes.
 s.root=trs(BOSS_CENTER,[0,s.yaw,0]);for(let i=0;i<12;i++)s.root[i]*=growth;
 const torso=pivot([0,8,0],[s.lean+.014*Math.sin(s.t*2.1)+.21*reach,0,.035*strike],[0,0,1.1*reach]);
 const head=multiply(torso,pivot([2,15.5,9.6],[s.pitch*.68+.29*reach,s.headYaw*.90,s.roll*.83],[Math.sin(s.headYaw)*reach*1.4,-.2*strike-1.65*reach,.5*strike+4.6*reach]));
 const a=smoothArmPose(s,attack,dt,2);
 const left=multiply(torso,pivot([-7.6,17.0,0],a.left));
 const right=multiply(torso,pivot([7.6,17.0,0],a.right));
 const bones=new Float32Array(15*16);for(let i=0;i<15;i++)bones.set(i===1?torso:i===2?head:i===3?left:i===4?right:trs([0,0,0]),i*16);
 finishPose(s,bones,head,p,reach,2);return s;
}
export class SectorXBoss{
 constructor(gl,form=1){this.gl=gl;this.form=form;this.parts=[];this.motion=newBossMotion();this.opacity=1;}
 async load(data){
  const gl=this.gl,decoded=decodeBoss(data,this.form),parts=[],bodyCells=buildBodyCells(decoded);
  try{for(const p of decoded){
   if(this.form===2)await stabilizeAwakenedColors(p);
   const vao=gl.createVertexArray(),buffers=[];gl.bindVertexArray(vao);
   const attr=(i,v,n,type,normalized=false)=>{const b=gl.createBuffer();buffers.push(b);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,v,gl.STATIC_DRAW);gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,type,normalized,0,0);};
   attr(0,p.positions,3,gl.FLOAT);attr(1,p.normals,3,gl.FLOAT);attr(2,p.uv,2,gl.FLOAT);attr(7,p.colors,4,gl.FLOAT);attr(9,p.joints,4,gl.UNSIGNED_BYTE);attr(10,p.weights,4,gl.FLOAT);
   const ib=gl.createBuffer();buffers.push(ib);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,p.indices,gl.STATIC_DRAW);gl.bindVertexArray(null);
   const part={vao,buffers,count:p.indices.length,type:p.indices instanceof Uint32Array?gl.UNSIGNED_INT:p.indices instanceof Uint16Array?gl.UNSIGNED_SHORT:gl.UNSIGNED_BYTE,emit:p.emit,base:null,emissive:null,doubleSided:p.doubleSided};parts.push(part);const tiled=this.form===2;const max=gl.getParameter(gl.MAX_TEXTURE_SIZE);
   if(tiled&&max<1600)throw Error('2차 보스 텍스처 지원 한도 부족');
   // Integer 2:1 fallback preserves atlas cell boundaries; never 2048 or 1024.
   part.base=await texture(gl,p.base,[255,255,255,255],p.repeat,tiled?(max>=3200?3200:1600):2048,tiled?(max>=3200?1:0):null);
   if(p.emissive)part.emissive=await texture(gl,p.emissive,[0,0,0,255],p.repeat,tiled?1600:1024,tiled?0:null);
  }}catch(e){this.disposeParts(parts);throw e;}
  this.disposeParts(this.parts);this.parts=parts;this.bodyCells=bodyCells;
  if(!this.black)this.black=await texture(gl,null,[0,0,0,255]);
  this.motion=newBossMotion();
 }
 disposeParts(parts){for(const p of parts){this.gl.deleteVertexArray(p.vao);for(const b of p.buffers)this.gl.deleteBuffer(b);if(p.base)this.gl.deleteTexture(p.base);if(p.emissive)this.gl.deleteTexture(p.emissive);}}
 draw(u){const gl=this.gl,s=this.motion;if(!this.parts.length||!s.active||!s.root||!s.bones)return;
  gl.uniform1i(u.worldObject,1);gl.uniform1i(u.skinActive,1);gl.uniform1i(u.fpActive,0);gl.uniform1f(u.character,1);gl.uniform1f(u.clay,0);gl.uniform1f(u.actorOpacity,this.opacity);gl.uniform1f(u.sectorXBossMaterial,this.form===2?1:0);gl.uniform1f(u.sectorXReveal,this.reveal??-1);gl.uniform1f(u.flexAmount,0);gl.uniform3f(u.offset,0,0,0);gl.uniformMatrix4fv(u.objectMatrix,false,s.root);gl.uniformMatrix4fv(u.skinBones,false,s.bones);
  gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,this.black);gl.uniform1i(u.skinEmission,4);
  gl.activeTexture(gl.TEXTURE3);gl.uniform1i(u.skinBase,3);
  for(const p of this.parts){gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,p.emissive??this.black);gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,p.base);if(p.doubleSided)gl.disable(gl.CULL_FACE);gl.bindVertexArray(p.vao);gl.vertexAttrib3f(3,0,0,0);gl.vertexAttrib3f(4,1,0,0);gl.vertexAttrib3f(5,0,1,0);gl.vertexAttrib3f(6,0,0,1);gl.vertexAttrib4f(8,p.emit,.18,1,2);gl.drawElements(gl.TRIANGLES,p.count,p.type,0);if(p.doubleSided)gl.enable(gl.CULL_FACE);}
  gl.bindVertexArray(null);gl.uniform1f(u.sectorXBossMaterial,0);gl.uniform1f(u.sectorXReveal,-1);gl.uniform1i(u.skinActive,0);gl.uniform1i(u.worldObject,0);gl.uniform1f(u.character,0);gl.activeTexture(gl.TEXTURE0);
 }
}
