import {createScene,randomCargo,PARCELS} from '../dist/mission.js';import {COOP_POOLS} from '../dist/coop-cargo.js';import {EXTENSION_CARGO} from '../dist/map-layout.js';import {LOW_SHELTERS} from '../dist/low-shelters.js';import {ADDITIONAL_DOCKS,docksFor} from '../dist/dispatch-bays.js';import {worldBounds} from '../dist/movement.js';import {RUN_LANES} from '../dist/layout.js';import {lockersFor} from '../dist/lockers.js';
const [a]=createScene('normal',3),[b]=createScene('hard',3),blocks=a.blocks.concat(b.blocks,worldBounds);
const cargo=[...PARCELS,...COOP_POOLS.flat(),...EXTENSION_CARGO,...Array.from({length:150},()=>randomCargo(Math.random,30,'normal')).flat()].map(p=>p.pos);
const zones=[['B',-13,13,-19,19],['C01',-41,-17,-6,19],['D03',-41,-17,24,52],['D02',-13,13,24,52],['C02',-41,-17,56,76],['D04',-13,13,56,76]];
for(const [name,x0,x1,z0,z1] of zones){
 const candidates=[];
 for(let x=x0;x<=x1;x+=.5)for(let z=z0;z<=z1;z+=.5){
  if(blocks.some(q=>q[0]<x+.85&&q[2]>x-.85&&q[1]<z+.72&&q[3]>z-2.55&&q[4]<2.25&&q[5]>.025))continue;
  if(cargo.some(([a,y,b])=>y<2.3&&Math.abs(a-x)<1.1&&b>z-2.85&&b<z+1.1))continue;
  if([...docksFor('hard'),...ADDITIONAL_DOCKS].some(([a,,b])=>Math.abs(a-x)<3&&Math.abs(b-z)<4))continue;
  if(LOW_SHELTERS.some(([a,b])=>Math.abs(a-x)<2.5&&Math.abs(b-z)<3.5))continue;
  if(lockersFor('hard').some(l=>Math.abs(l.x-x)<2.0&&Math.abs(l.z-z)<4))continue;
  if(RUN_LANES.some(({a,b,width})=>x>Math.min(a[0],b[0])-width/2-.85&&x<Math.max(a[0],b[0])+width/2+.85&&z>Math.min(a[1],b[1])-width/2-.72&&z<Math.max(a[1],b[1])+width/2+2.55))continue;
  const score=Math.min(x-x0,x1-x,z-z0,z1-z);candidates.push({x,z,score});
 }
 candidates.sort((a,b)=>a.score-b.score);const chosen=[];for(const p of candidates){if(chosen.every(q=>Math.hypot(p.x-q.x,p.z-q.z)>3))chosen.push(p);if(chosen.length===8)break;}console.log('LOCKER_SURVEY '+JSON.stringify({name,count:candidates.length,chosen}));
}
