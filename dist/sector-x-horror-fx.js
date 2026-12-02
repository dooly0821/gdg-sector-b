// Two eye glows and short view-aligned red gaze ribbons, world depth tested.
import {bossEyePoints} from './sector-x-boss.js';
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const unit=p=>{const l=Math.hypot(...p)||1;return p.map(v=>v/l);};
export function eyeFrame(boss,player,evolution){
 if(!boss?.motion?.active||!player||player.hidden||player.dead)return [];
 const s=boss.motion,form=boss.form,age=evolution?.active?evolution.age:-1;
 if(form===1&&s.t<2.2)return [];
 const power=age>=0&&form===2?smooth(1.25,1.95,age):.64+.36*(s.reach??0);
 if(power<=.01)return [];
 const target=[player.x,player.y+(player.bodyHeight??1.7)-.12,player.z];
 return bossEyePoints(s,form).map(p=>{
  const dir=unit(target.map((v,i)=>v-p[i])),dist=Math.hypot(...target.map((v,i)=>v-p[i]));
  const start=p.map((v,i)=>v+dir[i]*(form===2?.16:.12));
  const beam=Math.min(Math.max(0,dist-1),form===2?5.5:3.2);
  return {p:start,end:start.map((v,i)=>v+dir[i]*beam),size:form===2?.48:.25,power,beam:age>=0&&age<2.6?.18:.26+.30*(s.reach??0),width:form===2?.08:.045};
 });
}
const VS=`#version 300 es
precision highp float;
layout(location=0) in vec2 q;
uniform mat4 vp;uniform vec3 start,end,right,up;
uniform float size,mode;
out vec2 uv;
void main(){uv=q;vec3 p=mode<.5?start+(right*q.x+up*q.y)*size:mix(start,end,q.x*.5+.5)+right*q.y*size;gl_Position=vp*vec4(p,1.);}`;
const FS=`#version 300 es
precision mediump float;in vec2 uv;uniform float mode,power;out vec4 color;
void main(){float r=length(uv),a=mode<.5?exp(-r*r*5.)*(1.-smoothstep(.65,1.,r)):(1.-smoothstep(.05,1.,abs(uv.y)))*(1.-smoothstep(.0,1.,uv.x*.5+.5));vec3 c=mix(vec3(1.,.012,.018),vec3(1.,.72,.55),mode<.5?exp(-r*r*36.):.2);color=vec4(c,a*power);}`;
export class SectorXEyes{
 constructor(gl){this.gl=gl;const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
 const v=compile(gl.VERTEX_SHADER,VS),f=compile(gl.FRAGMENT_SHADER,FS);this.p=gl.createProgram();gl.attachShader(this.p,v);gl.attachShader(this.p,f);gl.linkProgram(this.p);gl.deleteShader(v);gl.deleteShader(f);if(!gl.getProgramParameter(this.p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(this.p));
 this.vao=gl.createVertexArray();const b=gl.createBuffer();gl.bindVertexArray(this.vao);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);gl.bindVertexArray(null);this.u=Object.fromEntries(['vp','start','end','right','up','size','mode','power'].map(k=>[k,gl.getUniformLocation(this.p,k)]));}
 draw(rows,vp,forward){if(!rows.length||!vp)return;const gl=this.gl,u=this.u,right=unit([-forward[2],0,forward[0]]),up=unit([right[1]*forward[2]-right[2]*forward[1],right[2]*forward[0]-right[0]*forward[2],right[0]*forward[1]-right[1]*forward[0]]);
 gl.useProgram(this.p);gl.bindVertexArray(this.vao);gl.uniformMatrix4fv(u.vp,false,vp);gl.uniform3fv(u.up,up);gl.enable(gl.DEPTH_TEST);gl.depthMask(false);gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
 for(const row of rows){gl.uniform3fv(u.start,row.p);gl.uniform3fv(u.end,row.end);gl.uniform3fv(u.right,right);gl.uniform1f(u.size,row.size);gl.uniform1f(u.power,row.power);gl.uniform1f(u.mode,0);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
 const d=unit(row.end.map((v,i)=>v-row.p[i])),cross=[d[1]*forward[2]-d[2]*forward[1],d[2]*forward[0]-d[0]*forward[2],d[0]*forward[1]-d[1]*forward[0]];gl.uniform3fv(u.right,Math.hypot(...cross)>.01?unit(cross):right);gl.uniform1f(u.mode,1);gl.uniform1f(u.size,row.width);gl.uniform1f(u.power,row.power*row.beam);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);}
 gl.depthMask(true);gl.disable(gl.BLEND);gl.enable(gl.CULL_FACE);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.bindVertexArray(null);}
}
export function horrorTremor(boss,evolution,encounter){
 const t=boss?.motion?.t??-1,a=encounter?.attack;
 if(evolution?.active)return .9*smooth(0,.5,evolution.age)*(1-smooth(6.4,8,evolution.age));
 if(t>=0&&t<5.5)return .55*smooth(0,.6,t)*(1-smooth(4.4,5.5,t));
 if(a?.stage==='active'){const p=a.progress*a.active;return (a.id===1||a.id===3?.95:.50)*Math.exp(-p*4);}
 return .26*(boss?.motion?.reach??0);
}
