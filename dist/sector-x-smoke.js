// Local billboard smoke. One instanced draw, no rigid bodies, no global fog.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const hash=n=>{const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v);};
export function smokeFrame(first,evolution,eye){
 const black=!!evolution?.active,age=black?evolution.age:first?.active&&!evolution?.completed?first.t:-1;
 if(!Number.isFinite(age)||age<=0||age>=5.5)return [];
 const envelope=smooth(0,.55,age)*(1-smooth(4.1,5.5,age));
 const count=black?24:18,rows=[];
 for(let i=0;i<count;i++){
  const start=(i%6)*.23,life=2.8+hash(i+41)*.65;if(age<start)continue;
  const cycle=Math.floor((age-start)/life),t=((age-start)%life)/life;
  const seed=i+cycle*53+(black?191:0),angle=i*2.399963+hash(seed)*.8+t*.55;
  const radius=(black?2.2:1.3)+t*(black?10:7)+hash(seed+3)*2.3;
  const y=(black?2.3+(i%4)*2.7:.55+(i%3)*.8)+t*(black?13:8);
  const x=-14+Math.cos(angle)*radius,z=63+Math.sin(angle)*radius;
  const size=(black?3.3:2.4)+t*(black?5:3.7)+hash(seed+11)*.9;
  const dist=Math.hypot(x-eye[0],y-eye[1],z-eye[2]);
  // Never let a particle envelop the camera or dominate the view.
  const alpha=(black?.43:.34)*envelope*smooth(0,.16,t)*(1-smooth(.65,1,t))*smooth(size*.65,size*1.65,dist);
  if(alpha>.003)rows.push({x,y,z,size,alpha,angle:hash(seed+17)*6.28+t*.8,black,dist});
 }
 return rows.sort((a,b)=>b.dist-a.dist);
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
 float density=smoothstep(.13,.78,n*.72+n2*.28)*edge;
 vec3 red=mix(vec3(.22,.017,.024),vec3(.72,.075,.055),n);
 vec3 ink=mix(vec3(.012,.009,.018),vec3(.095,.082,.11),n);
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
  this.gl=gl;this.p=program(gl);this.vao=gl.createVertexArray();this.buf=gl.createBuffer();this.data=new Float32Array(24*7);
  gl.bindVertexArray(this.vao);gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);gl.bufferData(gl.ARRAY_BUFFER,this.data.byteLength,gl.DYNAMIC_DRAW);
  for(const [i,n,o] of [[0,4,0],[1,3,16]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,28,o);gl.vertexAttribDivisor(i,1);}
  gl.bindVertexArray(null);this.tex=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.tex);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,128,128,0,gl.RED,gl.UNSIGNED_BYTE,cloudTexture());
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  this.u=Object.fromEntries(['vp','right','up','cloud'].map(k=>[k,gl.getUniformLocation(this.p,k)]));
 }
 draw(rows,vp,forward){
  if(!rows.length||!vp)return;const gl=this.gl,n=Math.min(24,rows.length);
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
