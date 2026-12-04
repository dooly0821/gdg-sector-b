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
 const near=(a,p)=>a&&a.y===p.y&&Math.hypot(a.x-p.x,a.z-p.z)<3.5;
 const valid=pool.filter(p=>(!old||Math.hypot(p.x-old.x,p.z-old.z)>=5)&&!stock.some(c=>c.id!==id&&(near(c,p)||near(c.home,p))));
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

// A stock slot remains reserved while its parcel is carried or on the floor.
export const X_CARGO_HELD=Number.MAX_SAFE_INTEGER;
export function xCargoTarget(stock,s,elapsed){
 let best=null,dist=4;
 for(const c of stock){
  if(c.ready>elapsed||Math.abs(s.y-c.y)>=.65)continue;
  const d=(s.x-c.x)**2+(s.z-c.z)**2;
  if(d<dist){dist=d;best=c;}
 }
 return best;
}
export function takeXCargo(c,elapsed){
 c.home??={x:c.x,y:c.y,z:c.z,pickedAt:elapsed};
 c.ready=X_CARGO_HELD;
 return c.id;
}
export function placeXCargo(stock,id,s,elapsed,blocks,doors=[]){
 const c=stock.find(p=>p.id===id&&p.ready===X_CARGO_HELD);
 if(!c||!s.grounded)return false;
 const sin=Math.sin(s.yaw),cos=Math.cos(s.yaw),radius=.26;
 // Prefer a spot in front; try nearby alternatives at walls and railings.
 for(const [forward,side] of [[.95,0],[.64,.45],[.64,-.45],[0,0],[-.65,0]]){
  const x=s.x-sin*forward+cos*side,z=s.z-cos*forward-sin*side;
  const support=blocks.find(b=>['floor','deck','stair'].includes(b[6])&&
   Math.abs(b[5]-s.y)<=.25&&x>=b[0]+radius&&x<=b[2]-radius&&z>=b[1]+.13&&z<=b[3]-.13);
  if(!support)continue;
  const y=support[5];
  if(blocks.some(b=>b[5]>y+.045&&b[4]<y+.72&&x+radius>b[0]&&x-radius<b[2]&&z+radius>b[1]&&z-radius<b[3])||
     doors.some(b=>b[5]>y+.045&&b[4]<y+.72&&x+radius>b[0]&&x-radius<b[2]&&z+radius>b[1]&&z-radius<b[3])||
     stock.some(p=>p!==c&&((p.ready!==X_CARGO_HELD&&Math.abs(p.y-y)<.55&&Math.hypot(p.x-x,p.z-z)<.7)||
      (p.home&&Math.abs(p.home.y-y)<.55&&Math.hypot(p.home.x-x,p.home.z-z)<.7))))continue;
  Object.assign(c,{x,y,z,ready:elapsed});return true;
 }
 return false;
}
export function releaseXCargo(stock,id,elapsed,blocks,seed,{delivered=false,hardcore=true}={}){
 const c=stock.find(p=>p.id===id&&p.ready===X_CARGO_HELD);
 if(!c?.home)return;
 const {x,y,z,pickedAt}=c.home;delete c.home;
 Object.assign(c,{x,y,z,ready:elapsed});
 if(delivered&&hardcore)respawnXCargo(stock,c,pickedAt,blocks,seed);
 else if(delivered)c.ready=pickedAt+8;
}
