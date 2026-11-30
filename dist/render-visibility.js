// Conservative frustum rejection: no distance LOD or mesh/texture changes.
export function frustumPlanes(vp){
 const planes=[];for(let i=0;i<3;i++)for(const s of [-1,1]){
  const p=[0,1,2,3].map(j=>vp[4*j+3]+s*vp[4*j+i]),n=Math.hypot(p[0],p[1],p[2]);planes.push(p.map(v=>v/n));
 }return planes;
}
export function boxVisible(planes,center,half){
 for(const p of planes){
  const d=p[0]*center[0]+p[1]*center[1]+p[2]*center[2]+p[3];
  const r=Math.abs(p[0])*half[0]+Math.abs(p[1])*half[1]+Math.abs(p[2])*half[2];
  if(d+r<-.001)return false;
 }return true;
}
export function sphereVisible(planes,center,radius){
 return planes.every(p=>p[0]*center[0]+p[1]*center[1]+p[2]*center[2]+p[3]>-radius);
}
