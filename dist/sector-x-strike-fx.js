// Short, depth-tested attack ribbons. The same zones/progress drive damage,
// floor projections and these visible strike fronts. No physics or camera writes.
const C=[-14,63],TAU=Math.PI*2,MAX=384;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const colors={1:[1,.35,.075],2:[1,.55,.14],3:[1,.22,.06],4:[1,.09,.12],5:[.85,.18,.28],6:[1,.035,.02],7:[1,.18,.08]};
function supported(x,z,f){
 if(x<-42.8||x>14.8||z<25.2||z>100.8)return false;
 return f===0||x<=-35||x>=7||z<=33||z>=93;
}
export function strikeSegments(s){
 const a=s.attack;if(!a||a.stage!=='active'||s.hp<=0||s.finished)return [];
 const rows=[],elapsed=a.progress*a.active;
 const add=(x1,z1,x2,z2,f,h,id,opacity)=>{
  const x=(x1+x2)*.5,z=(z1+z2)*.5;if(!supported(x,z,f))return;
  rows.push({x1,z1,x2,z2,y:f*4.5+.035,h,color:colors[id],opacity});
 };
 const ring=(x,z,r,f,h,id,opacity,n)=>{
  for(let i=0;i<n;i++){const u=i*TAU/n,v=(i+1)*TAU/n;add(x+Math.sin(u)*r,z+Math.cos(u)*r,x+Math.sin(v)*r,z+Math.cos(v)*r,f,h,id,opacity);}
 };
 const ray=(angle,f,h,id,opacity)=>{
  for(let r=2;r<52;r+=1.4){const end=Math.min(r+1.4,52);add(C[0]+Math.sin(angle)*r,C[1]+Math.cos(angle)*r,C[0]+Math.sin(angle)*end,C[1]+Math.cos(angle)*end,f,h,id,opacity);}
 };
 for(const z of a.zones??[a]){
  if(elapsed>=z.active)continue;
  const t=clamp(elapsed/z.active),f=z.floorIndex??Math.round(z.floor/4.5);
  if(z.id===1){const r=2+49*t;ring(C[0],C[1],r,f,.78,1,.95,96);}
  else if(z.id===2||z.id===4){const angle=z.angle+2.5*t;ray(angle,f,z.id===4?1.42:2.15,z.id,.98);ray(angle-.10,f,z.id===4?1.18:1.6,z.id,.44);}
  else if(z.id===3){const u=clamp(elapsed/.45),opacity=(1-u)*.9+.1;for(const [dx,dz] of [[0,0],[5,3],[-5,-3]]){ring(z.x+dx,z.z+dz,Math.max(.22,2.9*u),f,.36+.85*(1-u),3,opacity,24);}}
  else if(z.id===6){for(const zz of [30,45,60,75,95])for(let x=-42;x<14;x+=3) add(x,zz,x+3,zz,f,.65,6,.8);}
  else if(z.id===7){for(const off of [-2.1,2.1]){for(let x=-42;x<14;x+=3)add(x,z.z+off,x+3,z.z+off,f,1.2,7,.85);for(let zz=26;zz<100;zz+=3)add(z.x+off,zz,z.x+off,zz+3,f,1.2,7,.85);}}
  else {ray(z.angle-.43,f,1.6,5,.82);ray(z.angle+.43,f,1.6,5,.82);ray(z.angle,f,.65,5,.48);}
 }
 return rows.slice(0,MAX);
}
const VS=`#version 300 es
precision highp float;
layout(location=0) in vec4 endpoints;
layout(location=1) in vec2 level;
layout(location=2) in vec4 rgba;
uniform mat4 vp;
out vec2 uv;out vec4 tint;
void main(){
 vec2 q=vec2(float(gl_VertexID&1),float((gl_VertexID>>1)&1));
 vec2 p=mix(endpoints.xy,endpoints.zw,q.x);
 uv=q;tint=rgba;
 gl_Position=vp*vec4(p.x,level.x+q.y*level.y,p.y,1.);
}`;
const FS=`#version 300 es
precision mediump float;
in vec2 uv;in vec4 tint;out vec4 color;
void main(){
 float base=1.-smoothstep(.0,1.,uv.y);
 float core=(uv.y-.14)*7.;float edge=exp(-core*core);
 float alpha=tint.a*(base*.45+edge*.53);
 color=vec4(mix(tint.rgb,vec3(1.,.92,.78),edge*.75),alpha);
}`;
export class SectorXStrikeFX{
 constructor(gl){
  this.gl=gl;const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const msg=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(msg);}return s;};
  const v=compile(gl.VERTEX_SHADER,VS),f=compile(gl.FRAGMENT_SHADER,FS);this.p=gl.createProgram();gl.attachShader(this.p,v);gl.attachShader(this.p,f);gl.linkProgram(this.p);gl.deleteShader(v);gl.deleteShader(f);if(!gl.getProgramParameter(this.p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(this.p));
  this.vp=gl.getUniformLocation(this.p,'vp');this.vao=gl.createVertexArray();this.buf=gl.createBuffer();this.data=new Float32Array(MAX*10);
  gl.bindVertexArray(this.vao);gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);gl.bufferData(gl.ARRAY_BUFFER,this.data.byteLength,gl.DYNAMIC_DRAW);
  for(const [i,n,offset] of [[0,4,0],[1,2,16],[2,4,24]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,40,offset);gl.vertexAttribDivisor(i,1);}gl.bindVertexArray(null);
 }
 draw(rows,vp){
  if(!rows.length||!vp)return;
  const gl=this.gl,n=Math.min(MAX,rows.length);for(let i=0;i<n;i++){const r=rows[i];this.data.set([r.x1,r.z1,r.x2,r.z2,r.y,r.h,...r.color,r.opacity],i*10);}
  gl.useProgram(this.p);gl.bindVertexArray(this.vao);gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);gl.bufferSubData(gl.ARRAY_BUFFER,0,this.data.subarray(0,n*10));gl.uniformMatrix4fv(this.vp,false,vp);
  gl.enable(gl.DEPTH_TEST);gl.depthMask(false);gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,n);
  gl.depthMask(true);gl.disable(gl.BLEND);gl.enable(gl.CULL_FACE);gl.bindVertexArray(null);
 }
}
