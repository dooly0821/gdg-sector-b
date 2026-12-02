// Sector X only. Six meshes from the approved 14m GLB, rendered in the
// existing WebGL pass. Cosmetic motion, never a player collider or camera input.
import {basis,multiply} from './world.js';
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,v)=>{const x=clamp((v-a)/(b-a));return x*x*(3-2*x);};
const angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const trs=(p,a=[0,0,0])=>new Float32Array([...basis(...a).flatMap(v=>[...v,0]),...p,1]);
const pivot=(p,a,t=[0,0,0])=>multiply(trs(p.map((v,i)=>v+t[i]),a),trs(p.map(v=>-v)));
export const BOSS_ASSET='./assets/characters/sector-x-boss.glb';
export const BOSS_CENTER=Object.freeze([-14,.08,63]);
export function decodeBoss(data){
 const d=new DataView(data);
 if(d.byteLength<20||d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==d.byteLength)throw Error('Invalid GLB');
 let j,bin;
 for(let o=12;o+8<=d.byteLength;){const n=d.getUint32(o,true),k=d.getUint32(o+4,true);o+=8;if(o+n>d.byteLength)throw Error('Truncated GLB');if(k===0x4e4f534a)j=JSON.parse(new TextDecoder().decode(new Uint8Array(data,o,n)));if(k===0x004e4942)bin=o;o+=n;}
 if(!j||bin===undefined||j.meshes?.length!==6||j.nodes?.length!==7||j.skins?.length)throw Error('Expected approved six-part unrigged boss GLB');
 const read=i=>{const a=j.accessors[i],v=j.bufferViews[a.bufferView],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],T={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType];if(!n||!T||v.byteStride||a.sparse)throw Error('Unsupported accessor');return new T(data,bin+(v.byteOffset??0)+(a.byteOffset??0),a.count*n);};
 const image=i=>{if(i==null)return null;const im=j.images[j.textures[i].source],v=j.bufferViews[im.bufferView];return new Blob([new Uint8Array(data,bin+(v.byteOffset??0),v.byteLength)],{type:im.mimeType});};
 const parts=j.meshes.map((m,i)=>{
  const p=m.primitives[0],a=p.attributes,positions=read(a.POSITION),indices=read(p.indices),uv=read(a.TEXCOORD_0),n=positions.length/3;
  if(indices.length%3||uv.length!==n*2||!indices.every(v=>v<n)||!positions.every(Number.isFinite))throw Error('Invalid boss geometry');
  const normals=a.NORMAL!=null?read(a.NORMAL):new Float32Array(positions.length);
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
   if(i===0){
    const head=smooth(4.6,6.8,z)*smooth(5.3,7.3,y)*(1-smooth(2.3,4.5,Math.abs(x-.8)));
    const upper=smooth(3.3,8.5,y)*(1-head);
    joints.set([0,1,2,0],o);weights.set([1-head-upper,upper,head,0],o);
   }else{joints.set([2,0,0,0],o);weights.set([1,0,0,0],o);}
  }
  return {positions,indices,uv,normals,colors,joints,weights,base:image(mat.baseColorTexture?.index),mr:image(mat.metallicRoughnessTexture?.index),rough:mat.roughnessFactor??1,metal:mat.metallicFactor??0,emit:i===2?.65:0,repeat:i===0};
 });
 const box=j.accessors[j.meshes[0].primitives[0].attributes.POSITION];
 if(Math.abs(box.max[1]-14)>.1||Math.abs(box.min[1])>.1)throw Error('Unexpected boss scale');
 return parts;
}
async function texture(gl,blob,color,repeat=false,limit=2048){
 const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
 if(blob){const b=await createImageBitmap(blob);let src=b;if(Math.max(b.width,b.height)>limit){const c=document.createElement('canvas'),s=limit/Math.max(b.width,b.height);c.width=Math.round(b.width*s);c.height=Math.round(b.height*s);c.getContext('2d').drawImage(b,0,0,c.width,c.height);src=c;}gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);b.close();}
 else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(color));
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.generateMipmap(gl.TEXTURE_2D);return t;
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
 const yawSpeed=attack?.stage==='active'?1.9:s.gesture==='twist'?1.3:.22+.07*s.anger;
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
 s.root=trs([BOSS_CENTER[0],BOSS_CENTER[1]-(1-emergence)*14,BOSS_CENTER[2]],[0,s.yaw,0]);
 const torso=pivot([0,4.8,0],[.018*Math.sin(s.t*1.6)+s.lean*.12,0,0],[0,.045*Math.sin(s.t*1.6),0]);
 const head=multiply(torso,pivot([.8,7.8,6.5],[s.pitch*.50,s.headYaw,s.roll],[0,-s.lean*.30,s.lean*.65]));
 const bones=new Float32Array(15*16);for(let i=0;i<15;i++)bones.set(i===1?torso:i===2?head:trs([0,0,0]),i*16);
 s.bones=bones;return s;
}
export class SectorXBoss{
 constructor(gl){this.gl=gl;this.parts=[];this.motion=newBossMotion();}
 async load(data){
  const gl=this.gl,decoded=decodeBoss(data),parts=[];
  try{for(const p of decoded){
   const vao=gl.createVertexArray(),buffers=[];gl.bindVertexArray(vao);
   const attr=(i,v,n,type,normalized=false)=>{const b=gl.createBuffer();buffers.push(b);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,v,gl.STATIC_DRAW);gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,type,normalized,0,0);};
   attr(0,p.positions,3,gl.FLOAT);attr(1,p.normals,3,gl.FLOAT);attr(2,p.uv,2,gl.FLOAT);attr(7,p.colors,4,gl.FLOAT);attr(9,p.joints,4,gl.UNSIGNED_BYTE);attr(10,p.weights,4,gl.FLOAT);
   const ib=gl.createBuffer();buffers.push(ib);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,p.indices,gl.STATIC_DRAW);gl.bindVertexArray(null);
   const part={vao,buffers,count:p.indices.length,type:p.indices instanceof Uint32Array?gl.UNSIGNED_INT:p.indices instanceof Uint16Array?gl.UNSIGNED_SHORT:gl.UNSIGNED_BYTE,emit:p.emit,base:null};parts.push(part);part.base=await texture(gl,p.base,[255,255,255,255],p.repeat);
  }}catch(e){this.disposeParts(parts);throw e;}
  this.disposeParts(this.parts);this.parts=parts;
  if(!this.black)this.black=await texture(gl,null,[0,0,0,255]);
  this.motion=newBossMotion();
 }
 disposeParts(parts){for(const p of parts){this.gl.deleteVertexArray(p.vao);for(const b of p.buffers)this.gl.deleteBuffer(b);if(p.base)this.gl.deleteTexture(p.base);}}
 draw(u){const gl=this.gl,s=this.motion;if(!this.parts.length||!s.active||!s.root||!s.bones)return;
  gl.uniform1i(u.worldObject,1);gl.uniform1i(u.skinActive,1);gl.uniform1i(u.fpActive,0);gl.uniform1f(u.character,1);gl.uniform1f(u.clay,0);gl.uniform1f(u.actorOpacity,1);gl.uniform1f(u.flexAmount,0);gl.uniform3f(u.offset,0,0,0);gl.uniformMatrix4fv(u.objectMatrix,false,s.root);gl.uniformMatrix4fv(u.skinBones,false,s.bones);
  gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,this.black);gl.uniform1i(u.skinEmission,4);
  gl.activeTexture(gl.TEXTURE3);gl.uniform1i(u.skinBase,3);
  for(const p of this.parts){gl.bindTexture(gl.TEXTURE_2D,p.base);gl.bindVertexArray(p.vao);gl.vertexAttrib3f(3,0,0,0);gl.vertexAttrib3f(4,1,0,0);gl.vertexAttrib3f(5,0,1,0);gl.vertexAttrib3f(6,0,0,1);gl.vertexAttrib4f(8,p.emit,.18,1,2);gl.drawElements(gl.TRIANGLES,p.count,p.type,0);}
  gl.bindVertexArray(null);gl.uniform1i(u.skinActive,0);gl.uniform1i(u.worldObject,0);gl.uniform1f(u.character,0);gl.activeTexture(gl.TEXTURE0);
 }
}
