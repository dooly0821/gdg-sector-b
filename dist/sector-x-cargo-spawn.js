import {X_BOUNDS,X_LEVELS,X_BAYS,X_LOCKERS,X_SHELTERS,X_CARGO_PICKUPS} from './sector-x-map.js';
const pools=new WeakMap();
export function cargoSpawnPools(blocks){
 let result=pools.get(blocks);if(result)return result;
 result=X_LEVELS.map(y=>{
  const out=[];
  for(let x=X_BOUNDS.west+2;x<=X_BOUNDS.east-2;x+=2.5)for(let z=X_BOUNDS.north+2;z<=X_BOUNDS.south-2;z+=2.5){
   if(y>0&&!(x<=-36||x>=8||z<=32||z>=94))continue;
   if(y===0&&Math.hypot(x+14,z-63)<10)continue;
   if(X_BAYS.some(p=>p.y===y&&Math.hypot(x-p.x,z-p.z)<7))continue;
   if([...X_LOCKERS,...X_SHELTERS].some(p=>p.y===y&&Math.hypot(x-p.x,z-p.z)<2.5))continue;
   if(blocks.some(b=>b[5]>y+.08&&b[4]<y+1.8&&x+.68>b[0]&&x-.68<b[2]&&z+.68>b[1]&&z-.68<b[3]))continue;
   if(!blocks.some(b=>Math.abs(b[5]-y)<.06&&x-.4>=b[0]&&x+.4<=b[2]&&z-.4>=b[1]&&z+.4<=b[3]))continue;
   out.push(Object.freeze({x,y,z}));
  }
  return Object.freeze(out);
 });pools.set(blocks,result);return result;
}
function pick(stock,blocks,seed,id,generation,y,old){
 const pool=cargoSpawnPools(blocks)[Math.round(y/4.5)]??[];
 const valid=pool.filter(p=>(!old||Math.hypot(p.x-old.x,p.z-old.z)>=5)&&!stock.some(c=>c.id!==id&&c.y===p.y&&Math.hypot(c.x-p.x,c.z-p.z)<3.5));
 if(!valid.length)return null;
 let h=(seed^Math.imul(id,0x9e3779b9)^Math.imul(generation+1,0x85ebca6b))>>>0;h=Math.imul(h^(h>>>16),0x7feb352d)>>>0;return valid[h%valid.length];
}
export function createXCargoStock(blocks,seed=0){
 const stock=X_CARGO_PICKUPS.map(p=>({...p,ready:0,generation:0}));
 for(const y of X_LEVELS)while(stock.filter(p=>p.y===y).length<3){
  const id=stock.length+1,p=pick(stock,blocks,seed,id,0,y);
  if(!p)break;stock.push({...p,id,ready:0,generation:0});
 }
 return stock;
}
export function respawnXCargo(stock,c,elapsed,blocks,seed){
 const gen=(c.generation??0)+1,point=pick(stock,blocks,seed,c.id,gen,c.y,c);
 if(point)Object.assign(c,point);c.generation=gen;c.ready=elapsed+10;
}
