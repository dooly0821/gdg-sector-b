import {createScene,PARCELS,randomCargo} from '../dist/mission.js';
import {COOP_POOLS} from '../dist/coop-cargo.js';
import {EXTENSION_CARGO} from '../dist/map-layout.js';
import {docksFor} from '../dist/dispatch-bays.js';
import {RUN_LANES} from '../dist/layout.js';
import {lockersFor} from '../dist/lockers.js';
import {worldBounds} from '../dist/movement.js';
const cargo=[...PARCELS,...COOP_POOLS.flat(),...EXTENSION_CARGO,...Array.from({length:100},()=>randomCargo(Math.random,30,'normal')).flat()].map(p=>p.pos);
for(const level of ['normal','hard']){
 const [w]=createScene(level,3),blocks=w.blocks.concat(worldBounds);
 const zones=[['D03',-41,-17,24,52],['C02',-41,-17,56,76],['D04',-13,13,56,76],['B',-13,13,-20,20],['C01',-41,-17,-7,19],['D02',-13,13,24,52]];
 for(const [name,x0,x1,z0,z1] of zones){
  const candidates=[];
  for(let z=z0;z<=z1;z+=.5)for(let x=x0;x<=x1;x+=.5){
   const clash=(a,b,c,d,h=2.15)=>blocks.some(q=>q[0]<c&&q[2]>a&&q[1]<d&&q[3]>b&&q[4]<h&&q[5]>.03);
   if(clash(x-1.85,z-1.25,x+1.85,z+1.25)||clash(x-1.2,z+1.25,x+1.2,z+2.7))continue;
   if(cargo.some(([a,y,b])=>y<2&&Math.abs(x-a)<2.1&&Math.abs(z-b)<2.1))continue;
   if(lockersFor(level).some(l=>Math.abs(l.x-x)<3&&Math.abs(l.z-z)<4))continue;
   if(RUN_LANES.some(({a,b,width})=>x>Math.min(a[0],b[0])-width/2-1.85&&x<Math.max(a[0],b[0])+width/2+1.85&&z>Math.min(a[1],b[1])-width/2-1.25&&z<Math.max(a[1],b[1])+width/2+1.25))continue;
   const gap=Math.min(...docksFor(level).map(([a,,b])=>Math.hypot(x-a,z-b)));if(gap<9)continue;
   candidates.push({x,z,gap:+gap.toFixed(2)});
  }
  candidates.sort((a,b)=>b.gap-a.gap);const chosen=[];for(const p of candidates){if(chosen.every(q=>Math.hypot(p.x-q.x,p.z-q.z)>3))chosen.push(p);if(chosen.length===8)break;}
  console.log('BAY_SURVEY '+JSON.stringify({level,name,count:candidates.length,chosen}));
 }
}
