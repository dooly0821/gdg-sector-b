import assert from 'node:assert/strict';
import {createScene} from '../dist/mission.js';
import {frustumPlanes,boxVisible,sphereVisible} from '../dist/render-visibility.js';
import {cameraView,perspective,multiply,unit} from '../dist/world.js';
import {adaptiveFrame} from '../dist/frame-pacing.js';
for(const level of ['normal','hard']){
 const [world]=createScene(level),groups=new Map();
 for(const {shape,pos,axes,m} of world.parts){
  const shadow=pos[1]<6.1&&shape!=='face'&&m.emission<.01&&!m.name.includes('wall')&&!m.name.includes('slab');
  const key=shape+':'+Math.floor(pos[0]/10)+':'+Math.floor(pos[2]/10)+':'+(+shadow);
  const g=groups.get(key)??{shape,min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity],count:0};g.count++;
  for(let k=0;k<3;k++){const rad=axes.reduce((s,v,j)=>s+Math.abs(v[k])*(shape==='sphere'||shape==='cylinder'&&j!==1?1:.5),0);g.min[k]=Math.min(g.min[k],pos[k]-rad);g.max[k]=Math.max(g.max[k],pos[k]+rad);}groups.set(key,g);
 }
 let before=0,after=0,oldInstances=0,newInstances=0,views=0;
 for(const eye of [[1.7,1.58,15],[0,1.58,-12],[-25,1.58,12],[-5,4.78,39],[-28,1.58,66],...(level==='hard'?[[0,7.98,91]]:[])]){
  for(let i=0;i<8;i++){views++;const f=unit([Math.sin(i*Math.PI/4),i%2?.12:0,Math.cos(i*Math.PI/4)]),planes=frustumPlanes(multiply(perspective(78*Math.PI/180,16/9,.045,95),cameraView(eye,f)));
   for(const g of groups.values()){
    const center=g.min.map((v,i)=>(v+g.max[i])*.5),half=g.max.map((v,i)=>v-center[i]),old=sphereVisible(planes,center,Math.hypot(...half)),tight=['box','face','sphere','cylinder'].includes(g.shape),next=tight?boxVisible(planes,center,half):old;
    if(old){before++;oldInstances+=g.count;}if(next){after++;newInstances+=g.count;}
    if(tight&&!next){assert(planes.some(p=>{for(let mask=0;mask<8;mask++){const v=center.map((x,k)=>x+((mask>>k)&1?1:-1)*half[k]);if(p[0]*v[0]+p[1]*v[1]+p[2]*v[2]+p[3]>=-.001)return false;}return true;}),'conservative rejection');}
   }
  }
 }
 assert(after<before&&newInstances<oldInstances);console.log('RENDER_CULL '+JSON.stringify({level,views,before,after,oldInstances,newInstances}));
}
for(const coop of [false,true]){
 const s={};adaptiveFrame(s,130,1000,coop);assert.equal(s.adaptiveScale,undefined);adaptiveFrame(s,130,1130,coop);assert.equal(s.adaptiveScale,.85);
 for(let i=0;i<50;i++)adaptiveFrame(s,130,1300+i*130,coop);assert.equal(s.adaptiveScale,coop?.5:.65);
 for(let i=0;i<3000;i++)adaptiveFrame(s,16,8000+i*16,coop);assert.equal(s.adaptiveScale,1);
}console.log('PASS severe frame stalls, existing scale bounds, gradual recovery');
