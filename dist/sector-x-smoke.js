// Local billboard smoke. One instanced draw, no rigid bodies, no global fog.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const hash=n=>{const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v);};
export const MAX_SMOKE=112;
// Staggered radial plumes from the platform, torso and shoulders. Dense
// during transformation, then peel away from the silhouette before combat.
export function smokeFrame(first,evolution,eye,quality='BALANCED',forward=null,scale=1){
 const black=!!evolution?.active,age=black?evolution.age:first?.active&&!evolution?.completed?first.t:-1;
 if(!Number.isFinite(age)||age<=0||age>=(black?8:5.5))return [];
 const envelope=smooth(0,.18,age)*(1-smooth(black?5.3:4.15,black?8:5.5,age));
 const tier=quality==='PERFORMANCE'||scale<=.55?0:scale<=.72?1:scale<=.87?2:3;
 const count=black?[64,80,96,112][tier]:[20,24,28,32][tier],rows=[];
 for(let i=0;i<count;i++){
  const tier=i%4,seed=i+(black?191:0);
  const start=(i%8)*.085,life=(black?4.4:2.7)+hash(seed+41)*.85;
  if(age<start)continue;
  const cycle=Math.floor((age-start)/life),t=((age-start)%life)/life;
  const k=seed+cycle*113,angle=i*2.399963+hash(k)*.68+t*(black?.94:.63);
  const spread=smooth(0,.85,t),burst=smooth(4.4,7.4,age);
  const radius=(black?[2.5,6.3,9.8,12.8][tier]:[1.1,2.8,4.8,6.5][tier])+spread*(black?7.4:5.2)+burst*(black?4.4:1.5)+hash(k+3)*1.7;
  const y=(black?[.6,4.8,10.0,16.5][tier]:[.5,2.1,4.2,6.5][tier])+t*(black?11:7.4)+Math.sin(t*5+i)*.65;
  const x=-14+Math.cos(angle)*radius,z=63+Math.sin(angle)*radius;
  const size=(black?4.4:2.5)+spread*(black?4.2:2.4)+hash(k+11)*1.3;
  const dx=x-eye[0],dy=y-eye[1],dz=z-eye[2],dist=Math.hypot(dx,dy,dz),depth=forward?dx*forward[0]+dy*forward[1]+dz*forward[2]:dist;
  if(forward&&depth < -size*1.65)continue;
  // Near-camera guard is based on the actual sprite radius. Never make a
  // full-screen black overlay, even if the player stands next to the boss.
  const near=smooth(size*.85,size*1.95,dist);
  const alpha=(black?.88:.49)*envelope*smooth(0,.12,t)*(1-smooth(.69,1,t))*near;
  if(alpha>.004)rows.push({x,y,z,size,alpha,angle:hash(k+17)*6.28+t*(i%2?.88:-.88),black,dist,depth});
 }
 return rows.sort((a,b)=>b.depth-a.depth);
}
// Local warning lights, smoothly staggered; never a full-screen strobe.
// At most 1.9 cycles/s per fixture; reduced motion keeps a steady red light.
export function alarmStrength(first,reduced=false){
 const t=first?.active?first.t:-1;
 if(!Number.isFinite(t)||t<0||t>=5.5||reduced)return 0;
 return smooth(0,.32,t)*(1-smooth(4.75,5.5,t));
}
export function alarmLamp(first,l,reduced=false){
 const a=alarmStrength(first,reduced);if(a===0)return 1;
 const t=first.t,phase=2*Math.PI*(1.15*t+.065*t*t)+l[0]*.095+l[2]*.082;
 const pulse=.5+.5*Math.sin(phase);
 return 1-a*.66*(1-pulse*pulse);
}
const VS=`#version 300 es
precision highp float;
layout(location=0) in vec4 centerSize;
layout(location=1) in vec3 params;
uniform mat4 vp;uniform vec3 right,up;
out vec2 uv;out float opacity;out float black;
void main(){
 vec2 q=vec2(float(gl_VertexID&1),float((gl_VertexID>>1)&1))*2.-1.;
 float a=params.y;mat2 rot=mat2(cos(a),sin(a),-sin(a),cos(a));
 uv=rot*q*.5+.5;opacity=params.x;black=params.z;
 gl_Position=vp*vec4(centerSize.xyz+(right*q.x+up*q.y*1.25)*centerSize.w,1.);
}`;
const FS=`#version 300 es
precision mediump float;
in vec2 uv;in float opacity;in float black;uniform sampler2D cloud;
out vec4 color;
void main(){
 vec2 q=uv-.5;float edge=1.-smoothstep(.25,.5,length(q));
 float n=texture(cloud,uv).r;
 float n2=texture(cloud,uv*1.31+vec2(.13,-.08)).r;
 float density=smoothstep(.06,.59,n*.74+n2*.26)*edge;
 vec3 red=mix(vec3(.23,.018,.022),vec3(.81,.095,.07),n);
 // Charcoal contours remain visible against a dark warehouse, with dense ink cores.
 vec3 ink=mix(vec3(.12,.105,.125),vec3(.008,.006,.011),smoothstep(.13,.7,n));
 color=vec4(mix(red,ink,black),density*opacity);
}`;
function program(gl){
 const p=gl.createProgram(),shaders=[];
 try{for(const [type,source] of [[gl.VERTEX_SHADER,VS],[gl.FRAGMENT_SHADER,FS]]){const s=gl.createShader(type);shaders.push(s);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));gl.attachShader(p,s);}
 gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p;
 }catch(e){gl.deleteProgram(p);throw e;}finally{for(const s of shaders)gl.deleteShader(s);}
}
export function cloudTexture(size=128){
 const value=(x,y)=>hash(x*73+y*193+13);
 function noise(x,y){const ix=Math.floor(x),iy=Math.floor(y),a=smooth(0,1,x-ix),b=smooth(0,1,y-iy);return (value(ix,iy)*(1-a)+value(ix+1,iy)*a)*(1-b)+(value(ix,iy+1)*(1-a)+value(ix+1,iy+1)*a)*b;}
 const pixels=new Uint8Array(size*size);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const u=x/size,v=y/size,r=Math.hypot(u-.5,v-.5),n=.57*noise(u*4,v*4)+.28*noise(u*9+4,v*9)+.15*noise(u*19,v*19+7);pixels[y*size+x]=Math.round(255*clamp((n*.84+.28)*(1-smooth(.26,.70,r))));}
 return pixels;
}
export class SectorXSmoke{
 constructor(gl){
  this.gl=gl;this.p=program(gl);this.vao=gl.createVertexArray();this.buf=gl.createBuffer();this.data=new Float32Array(MAX_SMOKE*7);
  gl.bindVertexArray(this.vao);gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);gl.bufferData(gl.ARRAY_BUFFER,this.data.byteLength,gl.DYNAMIC_DRAW);
  for(const [i,n,o] of [[0,4,0],[1,3,16]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,28,o);gl.vertexAttribDivisor(i,1);}
  gl.bindVertexArray(null);this.tex=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.tex);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,128,128,0,gl.RED,gl.UNSIGNED_BYTE,cloudTexture());
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  this.u=Object.fromEntries(['vp','right','up','cloud'].map(k=>[k,gl.getUniformLocation(this.p,k)]));
 }
 draw(rows,vp,forward){
  if(!rows.length||!vp)return;const gl=this.gl,n=Math.min(MAX_SMOKE,rows.length);
  const len=Math.hypot(forward[0],forward[2])||1,right=[-forward[2]/len,0,forward[0]/len],up=[-forward[1]*right[2],forward[2]*right[0]-forward[0]*right[2],forward[1]*right[0]];
  for(let i=0;i<n;i++){const r=rows[i];this.data.set([r.x,r.y,r.z,r.size,r.alpha,r.angle,+r.black],i*7);}
  // After opaque world and boss: respect their depth, but do not write smoke depth.
  gl.useProgram(this.p);gl.bindVertexArray(this.vao);gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);gl.bufferSubData(gl.ARRAY_BUFFER,0,this.data.subarray(0,n*7));
  gl.uniformMatrix4fv(this.u.vp,false,vp);gl.uniform3fv(this.u.right,right);gl.uniform3fv(this.u.up,up);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.tex);gl.uniform1i(this.u.cloud,0);
  gl.enable(gl.DEPTH_TEST);gl.depthMask(false);gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,n);
  gl.depthMask(true);gl.disable(gl.BLEND);gl.enable(gl.CULL_FACE);gl.bindVertexArray(null);
 }
}
