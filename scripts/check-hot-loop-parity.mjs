import assert from 'node:assert/strict';
import {createScene,randomCargo} from '../dist/mission.js';
import {createSectorX} from '../dist/sector-x-map.js';
import {lightBuffers,selectRenderLights} from '../dist/render-lights.js';
import {CoopClient,sameCargoSnapshot} from '../dist/multiplayer.js';

let seed=0x8ab361;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const worlds=[createScene('normal',4)[0].lights,createScene('hell',4)[0].lights,createSectorX().lights];
const lightsCases=Array.from({length:1024},(_,i)=>[
 [...worlds,[[-1,2,0,1,0],[1,3,0,0,.3]],[]][i%5],
 i%5===3?[0,0,0]:[random()*100-55,random()*10,random()*140-35],
 [undefined,0,.2,.6,1][Math.floor(i/5)%5]
]);
for(const w of worlds)lightsCases.push([w.slice(0,3),[0,0,0],undefined],[[...w].concat(w),[0,0,0],1]);
function legacyLights(lights,eye,grid){
 const list=lights.map(l=>({l,score:Math.hypot(l[0]-eye[0],l[2]-eye[2])+(1-(grid??1))*(l[3]?0:16)}))
  .sort((a,b)=>a.score-b.score).slice(0,8).map(v=>v.l);
 while(list.length<8)list.push([0,10000,0,0]);
 return {positions:new Float32Array(list.flatMap(l=>l.slice(0,3))),red:new Float32Array(list.map(l=>l[3]??0)),pulse:new Float32Array(list.map(l=>l[4]??1))};
}
const buffer=lightBuffers(),nextLight=(...x)=>selectRenderLights(...x,buffer);
for(const v of lightsCases){
 const old=legacyLights(...v),next=nextLight(...v);
 for(const k of ['positions','red','pulse'])assert.deepEqual(next[k],old[k]);
}
const clone=x=>JSON.parse(JSON.stringify(x)),oldCargo=(a,b)=>a?.length===b?.length&&JSON.stringify(a)===JSON.stringify(b);
const cargoCases=[];
for(let i=0;i<1024;i++){
 const size=[30,40,50,70][i%4],a=randomCargo(random,size,i%2?'normal':'hell'),b=clone(a);
 if(i%8===0)b.at(-1).pos[2]+=1;
 if(i%17===0)b[1].area+=' changed';
 if(i%19===0)b[2].special='fragile';
 if(i%23===0)delete b[3].pos;
 if(i%29===0)b.reverse();
 if(i%31===0)b.pop();
 cargoCases.push([a,b]);
}
cargoCases.push([undefined,undefined],[null,undefined],[[],[]],[[],null],[[{p:0,x:1}],[{x:1,p:0}]]);
for(const v of cargoCases)assert.equal(sameCargoSnapshot(...v),oldCargo(...v));

const c=new CoopClient(),v=randomCargo(random,70,'hell');
const snap=(cargo,inputAck=1)=>({room:'QA',phase:'playing',cargo,players:[],inputAck});
c.accept({snapshot:snap(v)});c.accept({snapshot:snap(clone(v),2)});
assert.equal(c.snapshot.cargo,v,'identical cargo must retain its stable reference');
const changed=clone(v);changed[0].pos[2]+=.25;c.accept({snapshot:snap(changed,3)});
assert.equal(c.snapshot.cargo,changed,'new cargo must be applied');
c.accept({snapshot:snap(v,2)});assert.equal(c.snapshot.cargo,changed,'late sync must not undo the new cargo');

console.log('PASS exact lighting uniforms '+lightsCases.length+' views and '+cargoCases.length+' cargo comparisons (normal & boss scenes)');
if(process.env.HOT_LOOP_BENCH==='1'){
 const samples=(before,after,cases,count)=>{const sample=(fn)=>{const start=performance.now();let check=0;for(let i=0;i<count;i++)for(const row of cases)check+=fn(...row);return {ms:performance.now()-start,check};};
 sample(before);sample(after);
 const old=[],next=[];
 for(let i=0;i<5;i++){const r=[sample(before),sample(after),sample(after),sample(before)];assert(r.every(v=>v.check===r[0].check));old.push(r[0].ms,r[3].ms);next.push(r[1].ms,r[2].ms);}
 const median=a=>a.sort((x,y)=>x-y).slice(4,6).reduce((a,b)=>a+b,0)/2;return {old:median(old),new:median(next),iterations:cases.length*count};};
 console.log('LIGHTS_AB',JSON.stringify(samples((...x)=>legacyLights(...x).positions[0],(...x)=>nextLight(...x).positions[0],lightsCases,48)));
 console.log('CARGO_AB',JSON.stringify(samples(oldCargo,sameCargoSnapshot,cargoCases,8)));
}
