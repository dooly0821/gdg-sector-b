import assert from 'node:assert/strict';
import {SoftwareRenderer} from '../dist/software.js';
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
function reference(power,off,local){
 const w=this.w,h=this.h,F=this.f;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let i=y*w+x,iz=this.zbuffer[i];if(iz<=0)continue;
  const z=1/iz-.12,dx=(x-w*.5)/(F*iz)-(local.position[0]+off[0])*.3,dy=(h*.5-y)/(F*iz)-(local.position[1]+off[1])*.3,d=Math.hypot(dx,dy,z);if(z<=0)continue;
  const cone=clamp(((local.direction[0]*dx+local.direction[1]*dy-local.direction[2]*z)/Math.max(.001,d)-.87)/.105,0,1);const k=power*cone*cone*(3-2*cone)*Math.min(1.5,13/(d*d+2.5));if(k<.002)continue;
  let v=this.pixels[i],r=Math.min(255,(v&255)*(1+k)+12*k),g=Math.min(255,(v>>>8&255)*(1+k*.88)+10*k),b=Math.min(255,(v>>>16&255)*(1+k*.67)+7*k);this.pixels[i]=0xff000000|(b<<16)|(g<<8)|r;
 }
}
let seed=1;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const optimize=SoftwareRenderer.prototype.torch;let comparisons=0;
for(const [w,h] of [[320,220],[494,339],[760,522],[1100,756]]) {
 const original=new Uint32Array(w*h).map(()=>0xff000000|(rand()*0xffffff|0));
 const zbuffer=new Float32Array(w*h).map(()=>rand()<.15?0:.04+rand()*(rand()>.95?15:6));
 const f=h/(2*Math.tan(78*Math.PI/360));
 for(const direction of [[-.045,-.025,-1],[.42,.24,-.87],[-.5,.57,-.64],[-.65,-.45,.60]]){
  const view={position:[.325,-.283,-.887],direction},off=[-.04,.11,.05];
  const before={w,h,f,zbuffer,pixels:original.slice()},after={...before,pixels:original.slice()};
  reference.call(before,.85,off,view);optimize.call(after,.85,off,view);
  assert.deepEqual(after.pixels,before.pixels);
  comparisons+=w*h;
 }
}
console.log('PASS: '+comparisons.toLocaleString('en-US')+' identical software-flashlight pixels across four resolutions and aim directions');
const w=760,h=522,f=h/(2*Math.tan(78*Math.PI/360)),base={w,h,f,zbuffer:new Float32Array(w*h).map((_,i)=>i%11?1/(1.1+i%59*.1):0),pixels:new Uint32Array(w*h)},view={position:[.325,-.283,-.887],direction:[-.045,-.025,-1]};
const samples=[];
for(let k=0;k<7;k++){
 const one=fn=>{const t=performance.now();for(let f=0;f<10;f++){base.pixels.fill(0xff332211);fn.call(base,.85,[0,0,0],view);}return (performance.now()-t)/10;};
 if(k%2){const newMs=one(optimize);samples.push([one(reference),newMs]);}else samples.push([one(reference),one(optimize)]);
}
const median=arr=>arr.sort((a,b)=>a-b)[Math.floor(arr.length/2)];
console.log('FALLBACK_TORCH_MS '+JSON.stringify({reference:median(samples.map(x=>x[0])),optimized:median(samples.map(x=>x[1]))}));
