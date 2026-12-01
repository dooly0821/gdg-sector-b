// Surveyed clear floor footprints, separate from cargo, dispatch and run lanes.
// A 1.18 m ceiling admits crouching workers and the small Imp only.
export const LOW_SHELTERS=[[9.5,13],[-25,9.5],[-37.5,39],[11,37.5],[-25.5,64.5],[8,68]];
export const EXTRA_LOCKER_POINTS=[[-9.5,-20],[-25,13],[-40.5,37.5],[-13,39.5],[-35.5,57.5],[-6.5,60.5]];
export function buildLowShelters(w){
 const steel=w.mat('hide-rack-steel','#465361','metal'),edge=w.mat('hide-rack-edge','#ad8541','paint');
 for(const [x,z] of LOW_SHELTERS){
  const solid=(a,y,b,width,height,depth,kind)=>{w.box(a,y+height/2,b,width,height,depth,steel);w.block(a-width/2,b-depth/2,a+width/2,b+depth/2,y,y+height,kind);};
  solid(x,1.18,z,2.6,.14,1.45,'shelf');
  for(const dx of [-1.22,1.22])for(const dz of [-.64,.64])solid(x+dx,0,z+dz,.12,2.35,.12,'rack-post');
  solid(x,2.21,z,2.6,.14,1.45,'shelf');w.box(x,1.24,z-.73,2.58,.075,.04,edge);
  w.sign(x,1.26,z-.758,1.65,.1,'LOW ACCESS / HIDE','#303638','#d8c496',Math.PI);
 }
}
export function shelfRefuge(s,blocks){
 if(!s.grounded||!(s.bodyHeight<1.20))return false;
 return blocks.some(b=>b[6]==='shelf'&&b[4]-s.y>=1.04&&b[4]-s.y<=1.45&&b[2]-b[0]>=.8&&b[3]-b[1]>=.7&&s.x>b[0]+.22&&s.x<b[2]-.22&&s.z>b[1]+.22&&s.z<b[3]-.22);
}
